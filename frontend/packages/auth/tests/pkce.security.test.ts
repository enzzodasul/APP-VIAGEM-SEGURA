import { describe, expect, it, vi, beforeEach } from "vitest";
import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet } from "jose";

const { mockRemoteJwks } = vi.hoisted(() => ({
  mockRemoteJwks: { current: null as unknown },
}));

vi.mock("jose", async () => {
  const actual = await vi.importActual<typeof import("jose")>("jose");
  return {
    ...actual,
    createRemoteJWKSet: () => mockRemoteJwks.current,
  };
});
import {
  buildPkceAuthorizeUrl,
  buildSsoLogoutUrl,
  consumePkceTransaction,
  exchangePkceCodeForTokens,
  resolveAllowedPostLogoutRedirectUri,
  savePkceTransaction,
  verifyIdTokenWithJwks,
} from "../src/index";

if (typeof globalThis.window === "undefined") {
  const store = new Map<string, string>();
  (globalThis as unknown as { window: unknown }).window = globalThis;
  (globalThis as unknown as { sessionStorage: Storage }).sessionStorage = {
    get length() { return store.size; },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => { store.delete(k); },
    setItem: (k: string, v: string) => { store.set(k, v); },
  };
}

describe("PKCE & OIDC Security Negative Tests", () => {
  beforeEach(() => {
    if (typeof globalThis.sessionStorage === "undefined") {
      const store = new Map<string, string>();
      vi.stubGlobal("window", globalThis);
      vi.stubGlobal("sessionStorage", {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
        clear: () => { store.clear(); },
      });
    }
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("rejects missing ID Token in verifyIdTokenWithJwks", async () => {
    await expect(
      verifyIdTokenWithJwks({
        idToken: "",
        jwksUri: "https://auth.example.com/jwks",
        issuer: "https://auth.example.com/realms/prod",
        audience: "viagem-rastreada-web",
        expectedNonce: "nonce-123",
      }),
    ).rejects.toThrow(/ausente/i);
  });

  it("rejects missing JWKS URI in verifyIdTokenWithJwks", async () => {
    await expect(
      verifyIdTokenWithJwks({
        idToken: "header.payload.sig",
        jwksUri: "",
        issuer: "https://auth.example.com/realms/prod",
        audience: "viagem-rastreada-web",
        expectedNonce: "nonce-123",
      }),
    ).rejects.toThrow(/ausente/i);
  });

  it("rejects missing issuer in verifyIdTokenWithJwks", async () => {
    await expect(
      verifyIdTokenWithJwks({
        idToken: "header.payload.sig",
        jwksUri: "https://auth.example.com/jwks",
        issuer: "",
        audience: "viagem-rastreada-web",
        expectedNonce: "nonce-123",
      }),
    ).rejects.toThrow(/ausente/i);
  });

  it("rejects alg=none / invalid signature in verifyIdTokenWithJwks", async () => {
    const unsignedJwt = `${btoa(JSON.stringify({ alg: "none", typ: "JWT" }))}.${btoa(
      JSON.stringify({
        iss: "https://auth.example.com/realms/prod",
        aud: "viagem-rastreada-web",
        nonce: "nonce-123",
        exp: Math.floor(Date.now() / 1000) + 300,
      }),
    )}.`;
    await expect(
      verifyIdTokenWithJwks({
        idToken: unsignedJwt,
        jwksUri: "https://auth.example.com/jwks",
        issuer: "https://auth.example.com/realms/prod",
        audience: "viagem-rastreada-web",
        expectedNonce: "nonce-123",
      }),
    ).rejects.toThrow();
  });

  it("rejects mismatched state on callback", async () => {
    const tx = await buildPkceAuthorizeUrl({
      authorizeEndpoint: "https://auth.example.com/auth",
      clientId: "viagem-rastreada-web",
      redirectUri: "https://app.example.com/login",
    });
    savePkceTransaction(tx);

    await expect(
      exchangePkceCodeForTokens({
        tokenEndpoint: "https://auth.example.com/token",
        clientId: "viagem-rastreada-web",
        redirectUri: "https://app.example.com/login",
        code: "auth-code-123",
        returnedState: "wrong-state",
      }),
    ).rejects.toThrow(/Estado OIDC inválido/i);
  });

  it("rejects callback replay (single-use PKCE transaction)", async () => {
    const tx = await buildPkceAuthorizeUrl({
      authorizeEndpoint: "https://auth.example.com/auth",
      clientId: "viagem-rastreada-web",
      redirectUri: "https://app.example.com/login",
    });
    savePkceTransaction(tx);
    const first = consumePkceTransaction();
    expect(first?.state).toBe(tx.state);
    const second = consumePkceTransaction();
    expect(second).toBeNull();
  });

  it("rejects expired PKCE transaction", async () => {
    const tx = await buildPkceAuthorizeUrl({
      authorizeEndpoint: "https://auth.example.com/auth",
      clientId: "viagem-rastreada-web",
      redirectUri: "https://app.example.com/login",
    });
    savePkceTransaction({ ...tx, expiresAt: Date.now() - 1000 });

    await expect(
      exchangePkceCodeForTokens({
        tokenEndpoint: "https://auth.example.com/token",
        clientId: "viagem-rastreada-web",
        redirectUri: "https://app.example.com/login",
        code: "auth-code-123",
        returnedState: tx.state,
      }),
    ).rejects.toThrow(/expirada/i);
  });

  it("rejects arbitrary post_logout_redirect_uri outside allowed origin", () => {
    const resolved = resolveAllowedPostLogoutRedirectUri(
      "https://evil.attacker.com/steal",
      "https://app.viagemrastreada.com",
    );
    expect(resolved).toBe("https://app.viagemrastreada.com/");
    const logoutUrl = buildSsoLogoutUrl({
      endSessionEndpoint: "https://auth.example.com/logout",
      postLogoutRedirectUri: resolved,
      idTokenHint: "id-token-123",
    });
    expect(logoutUrl).toContain("post_logout_redirect_uri=https%3A%2F%2Fapp.viagemrastreada.com%2F");
  });

  it("rejects invalid signature signed by a different RSA key", async () => {
    const { publicKey: trustedPub } = await generateKeyPair("RS256");
    const { privateKey: attackerPriv } = await generateKeyPair("RS256");
    const jwk = await exportJWK(trustedPub);
    jwk.kid = "key-1";
    jwk.alg = "RS256";
    mockRemoteJwks.current = createLocalJWKSet({ keys: [jwk] });
    const badJwt = await new SignJWT({ nonce: "nonce-123" })
      .setProtectedHeader({ alg: "RS256", kid: "key-1" })
      .setIssuer("https://auth.example.com/realms/prod")
      .setAudience("viagem-rastreada-web")
      .setExpirationTime("5m")
      .sign(attackerPriv);

    await expect(
      verifyIdTokenWithJwks({
        idToken: badJwt,
        jwksUri: "https://auth.example.com/jwks",
        issuer: "https://auth.example.com/realms/prod",
        audience: "viagem-rastreada-web",
        expectedNonce: "nonce-123",
      }),
    ).rejects.toThrow();
  });

  it("rejects wrong audience in signed ID Token", async () => {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = await exportJWK(publicKey);
    jwk.kid = "key-2";
    jwk.alg = "RS256";
    mockRemoteJwks.current = createLocalJWKSet({ keys: [jwk] });
    const jwt = await new SignJWT({ nonce: "nonce-123" })
      .setProtectedHeader({ alg: "RS256", kid: "key-2" })
      .setIssuer("https://auth.example.com/realms/prod")
      .setAudience("wrong-client")
      .setExpirationTime("5m")
      .sign(privateKey);

    await expect(
      verifyIdTokenWithJwks({
        idToken: jwt,
        jwksUri: "https://auth.example.com/jwks",
        issuer: "https://auth.example.com/realms/prod",
        audience: "viagem-rastreada-web",
        expectedNonce: "nonce-123",
      }),
    ).rejects.toThrow();
  });

  it("rejects wrong nonce in signed ID Token", async () => {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = await exportJWK(publicKey);
    jwk.kid = "key-3";
    jwk.alg = "RS256";
    mockRemoteJwks.current = createLocalJWKSet({ keys: [jwk] });
    const jwt = await new SignJWT({ nonce: "wrong-nonce" })
      .setProtectedHeader({ alg: "RS256", kid: "key-3" })
      .setIssuer("https://auth.example.com/realms/prod")
      .setAudience("viagem-rastreada-web")
      .setExpirationTime("5m")
      .sign(privateKey);

    await expect(
      verifyIdTokenWithJwks({
        idToken: jwt,
        jwksUri: "https://auth.example.com/jwks",
        issuer: "https://auth.example.com/realms/prod",
        audience: "viagem-rastreada-web",
        expectedNonce: "nonce-123",
      }),
    ).rejects.toThrow(/Nonce inválido/i);
  });
});
