import { jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose'

export async function verifyAccessJwt(
  token: string,
  opts: { jwks: JWTVerifyGetKey; teamDomain: string; audience: string },
): Promise<JWTPayload | null> {
  try {
    const { payload } = await jwtVerify(token, opts.jwks, {
      issuer: `https://${opts.teamDomain}`,
      audience: opts.audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp'],
    })
    return payload
  } catch {
    return null
  }
}

/** Routes the CLI's Access service token may call. Exact method and path, nothing else. */
const CLI_ROUTES = new Set(['POST /api/words/check', 'POST /api/words/batch'])

/**
 * Sorts a verified Access JWT into a caller: the owner (Access login, has an email), the CLI's
 * service token (no email, common_name equals the configured client ID), or nobody.
 */
export function accessDecision(
  claims: JWTPayload,
  req: { method: string; path: string },
  cliClientId: string | undefined,
): 'allow' | 'forbidden' | 'unauthorized' {
  const { email, common_name: commonName } = claims as { email?: unknown; common_name?: unknown }
  if (typeof email === 'string' && email !== '') return 'allow'
  if (typeof commonName === 'string' && commonName !== '' && !!cliClientId && commonName === cliClientId) {
    return CLI_ROUTES.has(`${req.method} ${req.path}`) ? 'allow' : 'forbidden'
  }
  return 'unauthorized'
}
