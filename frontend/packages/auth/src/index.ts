import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

export interface PkceTransaction {
  state: string;
  nonce: string;
  codeVerifier: string;
  redirectUri: string;
  createdAt: number;
  expiresAt: number;
}

export interface TokenExchangeResult {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
  expectedNonce?: string;
}

const PKCE_STORAGE_KEY = "vg_pkce_tx";

export function generateRandomString(length = 64): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export async function generateCodeChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function savePkceTransaction(tx: PkceTransaction): void {
  if (typeof window !== "undefined") {
    sessionStorage.setItem(PKCE_STORAGE_KEY, JSON.stringify(tx));
  }
}

export function consumePkceTransaction(): PkceTransaction | null {
  if (typeof window === "undefined") return null;
  const raw = sessionStorage.getItem(PKCE_STORAGE_KEY);
  sessionStorage.removeItem(PKCE_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PkceTransaction;
  } catch {
    return null;
  }
}

const PKCE_TX_TTL_MS = 10 * 60 * 1000;

export async function buildPkceAuthorizeUrl(params: {
  authorizeEndpoint: string;
  clientId: string;
  redirectUri: string;
  scope?: string;
}): Promise<{ url: string } & PkceTransaction> {
  const state = generateRandomString(32);
  const nonce = generateRandomString(32);
  const codeVerifier = generateRandomString(64);
  const codeChallenge = await generateCodeChallenge(codeVerifier);
  const createdAt = Date.now();
  const expiresAt = createdAt + PKCE_TX_TTL_MS;

  const url = new URL(params.authorizeEndpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("scope", params.scope ?? "openid profile email");
  url.searchParams.set("state", state);
  url.searchParams.set("nonce", nonce);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");

  return { url: url.toString(), state, nonce, codeVerifier, redirectUri: params.redirectUri, createdAt, expiresAt };
}

export async function exchangePkceCodeForTokens(params: {
  tokenEndpoint: string;
  clientId: string;
  redirectUri: string;
  code: string;
  returnedState: string;
}): Promise<TokenExchangeResult> {
  if (!params.code || !params.returnedState) {
    throw new Error("Parâmetros de callback OIDC ausentes.");
  }
  const tx = consumePkceTransaction();
  if (!tx || tx.state !== params.returnedState) {
    throw new Error("Estado OIDC inválido ou expirado.");
  }
  if (typeof tx.expiresAt !== "number" || Date.now() > tx.expiresAt) {
    throw new Error("Transação PKCE expirada. Inicie o login novamente.");
  }
  if (tx.redirectUri && tx.redirectUri !== params.redirectUri) {
    throw new Error("Redirect URI divergente da transação PKCE.");
  }
  const res = await fetch(params.tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: params.clientId,
      redirect_uri: params.redirectUri,
      code: params.code,
      code_verifier: tx.codeVerifier,
    }).toString(),
  });
  const data = (await res.json()) as Partial<TokenExchangeResult> & { error_description?: string };
  if (!res.ok || typeof data.access_token !== "string") {
    throw new Error(data.error_description ?? "Falha ao trocar código OIDC por tokens.");
  }
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    id_token: data.id_token,
    expires_in: data.expires_in,
    expectedNonce: tx.nonce,
  };
}

export async function revokeRefreshToken(params: {
  revocationEndpoint: string;
  clientId: string;
  refreshToken: string;
}): Promise<boolean> {
  try {
    const res = await fetch(params.revocationEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: params.clientId,
        token: params.refreshToken,
        token_type_hint: "refresh_token",
      }).toString(),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function resolveAllowedPostLogoutRedirectUri(
  candidateUri: string | undefined,
  allowedOrigin: string,
): string {
  const fallback = `${allowedOrigin}/`;
  if (!candidateUri) return fallback;
  try {
    const parsed = new URL(candidateUri, allowedOrigin);
    if (parsed.origin !== allowedOrigin) {
      return fallback;
    }
    return parsed.toString();
  } catch {
    return fallback;
  }
}

export function buildSsoLogoutUrl(params: {
  endSessionEndpoint: string;
  postLogoutRedirectUri: string;
  idTokenHint?: string;
}): string {
  const url = new URL(params.endSessionEndpoint);
  url.searchParams.set("post_logout_redirect_uri", params.postLogoutRedirectUri);
  if (params.idTokenHint) {
    url.searchParams.set("id_token_hint", params.idTokenHint);
  }
  return url.toString();
}

export async function verifyIdTokenWithJwks(params: {
  idToken: string;
  jwksUri: string;
  issuer: string;
  audience: string;
  expectedNonce: string;
}): Promise<JWTPayload> {
  if (!params.idToken || !params.jwksUri || !params.issuer || !params.audience || !params.expectedNonce) {
    throw new Error("Configuração OIDC, nonce ou ID Token ausente para validação.");
  }
  const jwks = createRemoteJWKSet(new URL(params.jwksUri));
  const { payload } = await jwtVerify(params.idToken, jwks, {
    issuer: params.issuer,
    audience: params.audience,
    algorithms: ["RS256"],
  });
  if (payload.nonce !== params.expectedNonce) {
    throw new Error("Nonce inválido no ID Token.");
  }
  if (typeof payload.azp === "string" && payload.azp !== params.audience) {
    throw new Error("Authorized party (azp) inválido no ID Token.");
  }
  return payload;
}
