import { Hono } from 'hono'
import { createRemoteJWKSet, type JWTVerifyGetKey } from 'jose'
import { BUILD_VERSION } from '../shared/version'
import { verifyAccessJwt } from './access'
import type { Env } from './env'

const remoteJwks = new Map<string, JWTVerifyGetKey>()

function getRemoteJwks(teamDomain: string): JWTVerifyGetKey {
  let jwks = remoteJwks.get(teamDomain)
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`))
    remoteJwks.set(teamDomain, jwks)
  }
  return jwks
}

export function createApp(opts: { jwks?: JWTVerifyGetKey } = {}) {
  const app = new Hono<{ Bindings: Env }>()

  app.use('/api/*', async (c, next) => {
    const hostname = new URL(c.req.url).hostname
    if (
      c.env.DEV_SKIP_ACCESS === 'true' &&
      (hostname === 'localhost' || hostname === '127.0.0.1')
    ) {
      return next()
    }
    const token = c.req.header('Cf-Access-Jwt-Assertion')
    const ok =
      !!token &&
      (await verifyAccessJwt(token, {
        jwks: opts.jwks ?? getRemoteJwks(c.env.ACCESS_TEAM_DOMAIN),
        teamDomain: c.env.ACCESS_TEAM_DOMAIN,
        audience: c.env.ACCESS_AUD,
      }))
    if (!ok) return c.json({ error: 'unauthorized' }, 401)
    return next()
  })

  app.get('/api/health', async (c) => {
    const row = await c.env.DB.prepare(
      'SELECT daily_learning, queue_size FROM settings WHERE id = 1',
    ).first<{ daily_learning: number; queue_size: number }>()
    if (!row) return c.json({ error: 'settings_missing' }, 500)
    return c.json({
      ok: true,
      version: BUILD_VERSION,
      db: { dailyLearning: row.daily_learning, queueSize: row.queue_size },
    })
  })

  app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404))

  return app
}
