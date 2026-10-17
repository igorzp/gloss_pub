import { apiJson } from './api'
import type { AnswerInput, AnswerResponse, SummaryResponse, TodayResponse } from '../shared/api'

export const sessionApi = {
  getToday: () => apiJson<TodayResponse>('GET', '/api/today'),
  startToday: () => apiJson<TodayResponse>('POST', '/api/today/start'),
  postAnswer: (input: AnswerInput) => apiJson<AnswerResponse>('POST', '/api/answers', input),
  getSummary: () => apiJson<SummaryResponse>('GET', '/api/today/summary'),
}

export const getToday = sessionApi.getToday
export const startToday = sessionApi.startToday
export const postAnswer = sessionApi.postAnswer
export const getSummary = sessionApi.getSummary
