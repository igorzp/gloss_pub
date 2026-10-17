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
  claims: { aud?: string; exp?: number | string | null; iss?: string } = {},
) {
  const jwt = new SignJWT({})
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(claims.iss ?? `https://${TEAM_DOMAIN}`)
    .setAudience(claims.aud ?? AUD)
    .setIssuedAt()
  if (claims.exp !== null) jwt.setExpirationTime(claims.exp ?? '1h')
  return jwt.sign(privateKey)
}
