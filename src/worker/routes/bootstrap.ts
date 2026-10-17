import { Hono } from 'hono'
import type { BootstrapResponse } from '../../shared/api'
import type { Env } from '../env'
import { servicesFor } from '../services'

export function bootstrapRoutes(now: () => string) {
  const app = new Hono<{ Bindings: Env }>()
  app.get('/bootstrap', async (c) => {
    const s = servicesFor(c.env, now)
    const [words, settings] = await Promise.all([s.words.list(), s.settings.get()])
    return c.json<BootstrapResponse>({ words, settings })
  })
  return app
}
