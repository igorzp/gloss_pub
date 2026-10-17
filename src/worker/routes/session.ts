import { Hono } from 'hono'
import type { AnswerResponse, SummaryResponse, TodayResponse } from '../../shared/api'
import type { LocalDate } from '../../shared/types'
import type { Env } from '../env'
import { errorResponse } from '../http'
import { servicesFor } from '../services'
import { answerInputSchema, parseBody } from '../validation'

export function sessionRoutes(now: () => string) {
  const app = new Hono<{ Bindings: Env; Variables: { localDate: LocalDate } }>()

  app.get('/today', async (c) => {
    return c.json<TodayResponse>(await servicesFor(c.env, now).session.today(c.get('localDate')))
  })

  app.post('/today/start', async (c) => {
    return c.json<TodayResponse>(await servicesFor(c.env, now).session.start(c.get('localDate')))
  })

  app.get('/today/summary', async (c) => {
    const r = await servicesFor(c.env, now).session.summary(c.get('localDate'), c.req.query('date'))
    return r.ok ? c.json<SummaryResponse>(r.value) : errorResponse(c, r)
  })

  app.post('/answers', async (c) => {
    const body = await parseBody(c, answerInputSchema)
    if (!body.ok) return c.json({ error: 'validation', issues: body.issues }, 400)
    const r = await servicesFor(c.env, now).session.answer(c.get('localDate'), body.value)
    return r.ok ? c.json<AnswerResponse>(r.value) : errorResponse(c, r)
  })

  return app
}
