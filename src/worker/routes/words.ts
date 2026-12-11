import { Hono } from 'hono'
import type { BatchAddResponse, CheckWordsResponse, DeleteWordResponse, WordResponse } from '../../shared/api'
import type { LocalDate } from '../../shared/types'
import type { Env } from '../env'
import { errorResponse, parseId } from '../http'
import { servicesFor } from '../services'
import { addMeaningsSchema, batchWordsSchema, checkWordsSchema, parseBody, renameSchema, wordInputSchema } from '../validation'

export function wordRoutes(now: () => string) {
  const app = new Hono<{ Bindings: Env; Variables: { localDate: LocalDate } }>()

  app.post('/words', async (c) => {
    const body = await parseBody(c, wordInputSchema)
    if (!body.ok) return c.json({ error: 'validation', issues: body.issues }, 400)
    const r = await servicesFor(c.env, now).words.create(body.value)
    return r.ok ? c.json<WordResponse>({ word: r.value }, 201) : errorResponse(c, r)
  })

  app.post('/words/check', async (c) => {
    const body = await parseBody(c, checkWordsSchema)
    if (!body.ok) return c.json({ error: 'validation', issues: body.issues }, 400)
    const results = await servicesFor(c.env, now).words.check(body.value.words)
    return c.json<CheckWordsResponse>({ results })
  })

  app.post('/words/batch', async (c) => {
    const body = await parseBody(c, batchWordsSchema)
    if (!body.ok) return c.json({ error: 'validation', issues: body.issues }, 400)
    const r = await servicesFor(c.env, now).words.addMany(body.value.words)
    return c.json<BatchAddResponse>(r, 201)
  })

  app.patch('/words/:id', async (c) => {
    const id = parseId(c.req.param('id'))
    if (id === null) return c.json({ error: 'not_found' }, 404)
    const body = await parseBody(c, renameSchema)
    if (!body.ok) return c.json({ error: 'validation', issues: body.issues }, 400)
    const r = await servicesFor(c.env, now).words.rename(id, body.value.text)
    return r.ok ? c.json<WordResponse>({ word: r.value }) : errorResponse(c, r)
  })

  app.delete('/words/:id', async (c) => {
    const id = parseId(c.req.param('id'))
    if (id === null) return c.json({ error: 'not_found' }, 404)
    const r = await servicesFor(c.env, now).words.deleteWord(id, c.get('localDate'))
    return r.ok ? c.json<DeleteWordResponse>(r.value) : errorResponse(c, r)
  })

  app.post('/words/:id/meanings', async (c) => {
    const id = parseId(c.req.param('id'))
    if (id === null) return c.json({ error: 'not_found' }, 404)
    const body = await parseBody(c, addMeaningsSchema)
    if (!body.ok) return c.json({ error: 'validation', issues: body.issues }, 400)
    const r = await servicesFor(c.env, now).words.addMeanings(id, body.value.meanings)
    return r.ok ? c.json<WordResponse>({ word: r.value }, 201) : errorResponse(c, r)
  })

  return app
}
