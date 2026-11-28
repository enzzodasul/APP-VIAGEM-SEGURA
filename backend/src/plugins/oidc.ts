// OIDC verification helper using jose
// ------------------------------------------------------------
// Exports utilities imported by the auth plugin.  Fetches the
// provider's JWKS and validates JWTs per the OIDC configuration.
// ------------------------------------------------------------

import { createRemoteJWKSet, jwtVerify, type JWTVerifyResult, type JWTPayload } from "jose";
import { env } from "../config/env.js";

// Re-export JWTPayload so other modules can reference it without
// importing jose directly.
export type { JWTPayload };

/**
 * Cached Remote JWK Set – created lazily on first use.
 */
let remoteJWKSet: ReturnType<typeof createRemoteJWKSet> | null = null;

function getRemoteJWKSet() {
  if (!env.OIDC_JWKS_URI) {
    throw new Error("OIDC_JWKS_URI not configured – OIDC integration is disabled.");
  }
  if (!remoteJWKSet) {
    remoteJWKSet = createRemoteJWKSet(new URL(env.OIDC_JWKS_URI));
  }
  return remoteJWKSet;
}

/**
 * Verifies an ID/access token issued by the configured OIDC provider.
 *
 * Checks: signature (JWKS), iss, aud (if configured), exp, nbf, structure.
 *
 * @param token Raw JWT string.
 * @returns Decoded payload on success.
 * @throws On any verification failure.
 */
export async function verifyIdToken(token: string): Promise<JWTPayload> {
  if (!token) {
    throw new Error("Missing token for verification");
  }

  const JWKS = getRemoteJWKSet();

  const opts: Parameters<typeof jwtVerify>[2] = {
    issuer: env.OIDC_ISSUER_URL,
    audience: env.OIDC_AUDIENCE ? [env.OIDC_AUDIENCE] : undefined,
  };

  const { payload } = (await jwtVerify(token, JWKS, opts)) as JWTVerifyResult;
  return payload;
}

/**
 * Extract a standard set of claims used throughout the API.
 */
export function extractUserClaims(payload: JWTPayload) {
  return {
    sub: payload.sub as string | undefined,
    email: (payload as Record<string, unknown>).email as string | undefined,
    email_verified: (payload as Record<string, unknown>).email_verified as boolean | undefined,
    orgClaim: (payload as Record<string, unknown>).org as string | undefined,
  };
}
