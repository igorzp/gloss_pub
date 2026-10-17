import { jwtVerify, type JWTVerifyGetKey } from 'jose'

export async function verifyAccessJwt(
  token: string,
  opts: { jwks: JWTVerifyGetKey; teamDomain: string; audience: string },
): Promise<boolean> {
  try {
    await jwtVerify(token, opts.jwks, {
      issuer: `https://${opts.teamDomain}`,
      audience: opts.audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp'],
    })
    return true
  } catch {
    return false
  }
}
