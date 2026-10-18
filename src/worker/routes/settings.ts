import { Hono } from 'hono'
import type { SettingsResponse } from '../../shared/api'
import type { Env } from '../env'
import { servicesFor } from '../services'
import { parseBody, settingsSchema } from '../validation'

export function settingsRoutes(now: () => string) {
  const app = new Hono<{ Bindings: Env }>()
  app.put('/settings', async (c) => {
    const body = await parseBody(c, settingsSchema)
    if (!body.ok) return c.json({ error: 'validation', issues: body.issues }, 400)
    const settings = await servicesFor(c.env, now).settings.update(body.value)
    return c.json<SettingsResponse>({ settings })
  })
  return app
}
