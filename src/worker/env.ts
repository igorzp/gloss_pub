export interface Env {
  DB: D1Database
  ACCESS_TEAM_DOMAIN: string
  ACCESS_AUD: string
  DEV_SKIP_ACCESS?: string
  /** Client ID of the CLI's Access service token. A Worker secret set in the dashboard. */
  CLI_TOKEN_CLIENT_ID?: string
}
