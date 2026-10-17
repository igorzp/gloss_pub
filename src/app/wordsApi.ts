import { apiJson } from './api'
import type {
  BootstrapResponse,
  DeleteMeaningResponse,
  DeleteWordResponse,
  MeaningInput,
  WordInput,
  WordResponse,
} from '../shared/api'

export const wordsApi = {
  getBootstrap: () => apiJson<BootstrapResponse>('GET', '/api/bootstrap'),
  createWord: (input: WordInput) => apiJson<WordResponse>('POST', '/api/words', input),
  renameWord: (id: number, text: string) => apiJson<WordResponse>('PATCH', `/api/words/${id}`, { text }),
  deleteWord: (id: number) => apiJson<DeleteWordResponse>('DELETE', `/api/words/${id}`),
  addMeanings: (wordId: number, inputs: MeaningInput[]) =>
    apiJson<WordResponse>('POST', `/api/words/${wordId}/meanings`, { meanings: inputs }),
  updateMeaning: (id: number, input: MeaningInput) => apiJson<WordResponse>('PATCH', `/api/meanings/${id}`, input),
  deleteMeaning: (id: number) => apiJson<DeleteMeaningResponse>('DELETE', `/api/meanings/${id}`),
  learnNext: (meaningId: number) => apiJson<WordResponse>('POST', `/api/meanings/${meaningId}/learn-next`),
}

export const getBootstrap = wordsApi.getBootstrap
export const createWord = wordsApi.createWord
export const renameWord = wordsApi.renameWord
export const deleteWord = wordsApi.deleteWord
export const addMeanings = wordsApi.addMeanings
export const updateMeaning = wordsApi.updateMeaning
export const deleteMeaning = wordsApi.deleteMeaning
export const learnNext = wordsApi.learnNext
