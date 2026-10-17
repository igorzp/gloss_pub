import { createApp } from './app'
import type { Env } from './env'

export default { fetch: createApp().fetch } satisfies ExportedHandler<Env>
