import { apiJson } from './api'
import type { AnswerInput, AnswerResponse, SummaryResponse, TodayResponse } from '../shared/api'
import type { LocalDate } from '../shared/types'

export const sessionApi = {
  getToday: () => apiJson<TodayResponse>('GET', '/api/today'),
  startToday: () => apiJson<TodayResponse>('POST', '/api/today/start'),
  postAnswer: (input: AnswerInput) => apiJson<AnswerResponse>('POST', '/api/answers', input),
  /** `date` pins the summary to the session's date (it may be yesterday after midnight). */
  getSummary: (date?: LocalDate) =>
    apiJson<SummaryResponse>('GET', date ? `/api/today/summary?date=${date}` : '/api/today/summary'),
}

export const getToday = sessionApi.getToday
export const startToday = sessionApi.startToday
export const postAnswer = sessionApi.postAnswer
export const getSummary = sessionApi.getSummary
