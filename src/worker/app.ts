import { Hono } from 'hono'
import { createRemoteJWKSet, type JWTVerifyGetKey } from 'jose'
import { BUILD_VERSION } from '../shared/version'
import { accessDecision, verifyAccessJwt } from './access'
import { isLocalDate } from '../shared/rules/dates'
import type { LocalDate } from '../shared/types'
import type { Env } from './env'
import { bootstrapRoutes } from './routes/bootstrap'
import { meaningRoutes } from './routes/meanings'
import { sessionRoutes } from './routes/session'
import { settingsRoutes } from './routes/settings'
import { wordRoutes } from './routes/words'

const remoteJwks = new Map<string, JWTVerifyGetKey>()

function getRemoteJwks(teamDomain: string): JWTVerifyGetKey {
  let jwks = remoteJwks.get(teamDomain)
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`))
    remoteJwks.set(teamDomain, jwks)
  }
  return jwks
}

export function createApp(opts: { jwks?: JWTVerifyGetKey; now?: () => string } = {}) {
  const now = opts.now ?? (() => new Date().toISOString())
  const app = new Hono<{ Bindings: Env; Variables: { localDate: LocalDate } }>()

  app.use('/api/*', async (c, next) => {
    const hostname = new URL(c.req.url).hostname
    if (
      c.env.DEV_SKIP_ACCESS === 'true' &&
      (hostname === 'localhost' || hostname === '127.0.0.1')
    ) {
      return next()
    }
    const token = c.req.header('Cf-Access-Jwt-Assertion')
    const claims = token
      ? await verifyAccessJwt(token, {
          jwks: opts.jwks ?? getRemoteJwks(c.env.ACCESS_TEAM_DOMAIN),
          teamDomain: c.env.ACCESS_TEAM_DOMAIN,
          audience: c.env.ACCESS_AUD,
        })
      : null
    const decision = claims
      ? accessDecision(claims, { method: c.req.method, path: c.req.path }, c.env.CLI_TOKEN_CLIENT_ID)
      : 'unauthorized'
    if (decision === 'unauthorized') return c.json({ error: 'unauthorized' }, 401)
    if (decision === 'forbidden') return c.json({ error: 'forbidden' }, 403)
    return next()
  })

  app.use('/api/*', async (c, next) => {
    const site = c.req.header('Sec-Fetch-Site')
    if (site !== undefined && site !== 'same-origin' && site !== 'none') {
      return c.json({ error: 'forbidden' }, 403)
    }
    const method = c.req.method
    if ((method === 'POST' || method === 'PATCH') && c.req.raw.body !== null) {
      const type = (c.req.header('Content-Type') ?? '').split(';')[0].trim().toLowerCase()
      if (type !== 'application/json') return c.json({ error: 'unsupported_media_type' }, 415)
    }
    return next()
  })

  app.use('/api/*', async (c, next) => {
    if (c.req.path === '/api/health') return next()
    const date = c.req.header('X-Local-Date')
    if (!date || !isLocalDate(date)) return c.json({ error: 'bad_local_date' }, 400)
    c.set('localDate', date)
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

  app.route('/api', bootstrapRoutes(now))
  app.route('/api', wordRoutes(now))
  app.route('/api', meaningRoutes(now))
  app.route('/api', sessionRoutes(now))
  app.route('/api', settingsRoutes(now))

  app.onError((err, c) => {
    console.error(err)
    return c.json({ error: 'internal' }, 500)
  })

  app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404))

  return app
}
