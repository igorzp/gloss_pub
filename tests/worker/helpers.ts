import type { createApp } from '../../src/worker/app'
import type { Env } from '../../src/worker/env'
import { SignJWT, createLocalJWKSet, type JWTVerifyGetKey, exportJWK, generateKeyPair } from 'jose'

export const TEAM_DOMAIN = 'test.cloudflareaccess.com'
export const AUD = 'test-aud'

export async function makeKeys(): Promise<{ privateKey: CryptoKey; jwks: JWTVerifyGetKey }> {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const jwk = { ...(await exportJWK(publicKey)), alg: 'RS256', kid: 'k1' }
  return { privateKey, jwks: createLocalJWKSet({ keys: [jwk] }) }
}

export function sign(
  privateKey: CryptoKey,
  claims: {
    aud?: string
    exp?: number | string | null
    iss?: string
    /** `null` leaves the claim out, as in a service-token JWT. */
    email?: string | null
    common_name?: string
  } = {},
) {
  const payload: Record<string, string> = {}
  if (claims.email !== null) payload.email = claims.email ?? 'owner@example.com'
  if (claims.common_name !== undefined) payload.common_name = claims.common_name
  const jwt = new SignJWT(payload)
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(claims.iss ?? `https://${TEAM_DOMAIN}`)
    .setAudience(claims.aud ?? AUD)
    .setIssuedAt()
  if (claims.exp !== null) jwt.setExpirationTime(claims.exp ?? '1h')
  return jwt.sign(privateKey)
}

/** Calls the app the way the client does and returns status plus parsed JSON. */
export function apiCaller(app: ReturnType<typeof createApp>, env: unknown, base: Record<string, string>) {
  return async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = base) {
    const res = await app.request(
      `https://gloss.example.workers.dev${path}`,
      {
        method,
        headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      env as Env,
    )
    return { status: res.status, body: (await res.json()) as any }
  }
}

export const meaning = (description: string, extra: Record<string, unknown> = {}) => ({
  partOfSpeech: null,
  description,
  examples: [],
  alsoAccept: [],
  ...extra,
})
