import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose'

export const TEAM_DOMAIN = 'test.cloudflareaccess.com'
export const AUD = 'test-aud'

export async function makeKeys() {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const jwk = { ...(await exportJWK(publicKey)), alg: 'RS256', kid: 'k1' }
  return { privateKey, jwks: createLocalJWKSet({ keys: [jwk] }) }
}

export function sign(
  privateKey: CryptoKey,
  claims: { aud?: string; exp?: number | string } = {},
) {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(`https://${TEAM_DOMAIN}`)
    .setAudience(claims.aud ?? AUD)
    .setIssuedAt()
    .setExpirationTime(claims.exp ?? '1h')
    .sign(privateKey)
}
