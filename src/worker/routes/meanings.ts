import { Hono } from 'hono'
import type { DeleteMeaningResponse, WordResponse } from '../../shared/api'
import type { LocalDate } from '../../shared/types'
import type { Env } from '../env'
import { errorResponse, parseId } from '../http'
import { servicesFor } from '../services'
import { meaningInputSchema, parseBody } from '../validation'

export function meaningRoutes(now: () => string) {
  const app = new Hono<{ Bindings: Env; Variables: { localDate: LocalDate } }>()

  app.patch('/meanings/:id', async (c) => {
    const id = parseId(c.req.param('id'))
    if (id === null) return c.json({ error: 'not_found' }, 404)
    const body = await parseBody(c, meaningInputSchema)
    if (!body.ok) return c.json({ error: 'validation', issues: body.issues }, 400)
    const r = await servicesFor(c.env, now).words.updateMeaning(id, body.value)
    return r.ok ? c.json<WordResponse>({ word: r.value }) : errorResponse(c, r)
  })

  app.delete('/meanings/:id', async (c) => {
    const id = parseId(c.req.param('id'))
    if (id === null) return c.json({ error: 'not_found' }, 404)
    const r = await servicesFor(c.env, now).words.deleteMeaning(id, c.get('localDate'))
    return r.ok ? c.json<DeleteMeaningResponse>(r.value) : errorResponse(c, r)
  })

  app.post('/meanings/:id/learn-next', async (c) => {
    const id = parseId(c.req.param('id'))
    if (id === null) return c.json({ error: 'not_found' }, 404)
    const r = await servicesFor(c.env, now).words.learnNext(id)
    return r.ok ? c.json<WordResponse>({ word: r.value }) : errorResponse(c, r)
  })

  return app
}
