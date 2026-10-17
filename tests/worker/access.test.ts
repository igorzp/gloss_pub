import type { JWTVerifyGetKey } from 'jose'
import { generateKeyPair } from 'jose'
import { verifyAccessJwt } from '../../src/worker/access'
import { AUD, TEAM_DOMAIN, makeKeys, sign } from './helpers'

describe('verifyAccessJwt', () => {
  const opts = (jwks: JWTVerifyGetKey) => ({
    jwks,
    teamDomain: TEAM_DOMAIN,
    audience: AUD,
  })

  it('accepts a valid token', async () => {
    const { privateKey, jwks } = await makeKeys()
    expect(await verifyAccessJwt(await sign(privateKey), opts(jwks))).toBe(true)
  })

  it('rejects a wrong audience', async () => {
    const { privateKey, jwks } = await makeKeys()
    const token = await sign(privateKey, { aud: 'other' })
    expect(await verifyAccessJwt(token, opts(jwks))).toBe(false)
  })

  it('rejects an expired token', async () => {
    const { privateKey, jwks } = await makeKeys()
    const token = await sign(privateKey, { exp: Math.floor(Date.now() / 1000) - 60 })
    expect(await verifyAccessJwt(token, opts(jwks))).toBe(false)
  })

  it('rejects a token signed by a different key', async () => {
    const { jwks } = await makeKeys()
    const other = await generateKeyPair('RS256')
    const token = await sign(other.privateKey)
    expect(await verifyAccessJwt(token, opts(jwks))).toBe(false)
  })

  it('rejects a token without exp', async () => {
    const { privateKey, jwks } = await makeKeys()
    const token = await sign(privateKey, { exp: null })
    expect(await verifyAccessJwt(token, opts(jwks))).toBe(false)
  })

  it('rejects a wrong issuer', async () => {
    const { privateKey, jwks } = await makeKeys()
    const token = await sign(privateKey, { iss: 'https://evil.cloudflareaccess.com' })
    expect(await verifyAccessJwt(token, opts(jwks))).toBe(false)
  })

  it('rejects garbage', async () => {
    const { jwks } = await makeKeys()
    expect(await verifyAccessJwt('not-a-jwt', opts(jwks))).toBe(false)
  })
})
