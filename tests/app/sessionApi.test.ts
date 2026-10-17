import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiJson } from '../../src/app/api'
import { getSummary } from '../../src/app/sessionApi'

vi.mock('../../src/app/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/app/api')>()
  return { ...actual, apiJson: vi.fn() }
})

beforeEach(() => {
  vi.mocked(apiJson).mockReset()
  vi.mocked(apiJson).mockResolvedValue({})
})

describe('sessionApi.getSummary', () => {
  it('pins the summary to the given date', async () => {
    await getSummary('2026-10-17')
    expect(apiJson).toHaveBeenCalledWith('GET', '/api/today/summary?date=2026-10-17')
  })

  it('omits the date param when none is given', async () => {
    await getSummary()
    expect(apiJson).toHaveBeenCalledWith('GET', '/api/today/summary')
  })
})
