import { apiJson } from './api'
import type { SettingsResponse } from '../shared/api'
import type { Settings } from '../shared/types'

export const settingsApi = {
  updateSettings: (s: Settings) => apiJson<SettingsResponse>('PUT', '/api/settings', s),
}

export const updateSettings = settingsApi.updateSettings
