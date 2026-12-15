import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import {
  buildPkceAuthorizeUrl,
  buildSsoLogoutUrl,
  consumePkceTransaction,
  exchangePkceCodeForTokens,
  resolveAllowedPostLogoutRedirectUri,
  revokeRefreshToken,
  savePkceTransaction,
  verifyIdTokenWithJwks,
} from "../src/index.js";

function createMemorySessionStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

describe("OIDC + PKCE Cryptographic & HTTP Server Security Suite", () => {
  let server: http.Server;
  let baseUrl: string;
  let privateKey: CryptoKey;
  let otherPrivateKey: CryptoKey;
  let jwksPayload: { keys: unknown[] };
  let lastRevokedToken: string | null = null;

  before(async () => {
    const kp = await generateKeyPair("RS256");
    privateKey = kp.privateKey;
    const jwk = await exportJWK(kp.publicKey);
    jwk.kid = "test-kid-1";
    jwk.use = "sig";
    jwk.alg = "RS256";
    jwksPayload = { keys: [jwk] };

    const otherKp = await generateKeyPair("RS256");
    otherPrivateKey = otherKp.privateKey;

    (globalThis as unknown as { window: unknown; sessionStorage: Storage }).sessionStorage =
      createMemorySessionStorage();
    (globalThis as unknown as { window: unknown }).window = {
      sessionStorage: (globalThis as unknown as { sessionStorage: Storage }).sessionStorage,
    };

    server = http.createServer(async (req, res) => {
      if (req.url === "/jwks") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(jwksPayload));
        return;
      }
      if (req.url === "/token" && req.method === "POST") {
        const idToken = await new SignJWT({ nonce: "valid-nonce-123", email: "user@empresa.com" })
          .setProtectedHeader({ alg: "RS256", kid: "test-kid-1" })
          .setIssuer(`${baseUrl}`)
          .setAudience("viagem-rastreada-web")
          .setSubject("sub-123")
          .setIssuedAt()
          .setExpirationTime("5m")
          .sign(privateKey);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            access_token: "acc-from-http-server",
            refresh_token: "ref-from-http-server",
            id_token: idToken,
            expires_in: 300,
          }),
        );
        return;
      }
      if (req.url === "/revoke" && req.method === "POST") {
        let body = "";
        req.on("data", (chunk) => {
          body += chunk;
        });
        req.on("end", () => {
          const params = new URLSearchParams(body);
          lastRevokedToken = params.get("token");
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ revoked: true }));
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("troca authorization code real via HTTP simulado, consome transação PKCE uma única vez e valida ID Token", async () => {
    const tx = await buildPkceAuthorizeUrl({
      authorizeEndpoint: `${baseUrl}/auth`,
      clientId: "viagem-rastreada-web",
      redirectUri: "http://localhost:5173/login",
    });
    savePkceTransaction({ state: tx.state, nonce: "valid-nonce-123", codeVerifier: tx.codeVerifier });

    const tokens = await exchangePkceCodeForTokens({
      tokenEndpoint: `${baseUrl}/token`,
      clientId: "viagem-rastreada-web",
      redirectUri: "http://localhost:5173/login",
      code: "auth-code-123",
      returnedState: tx.state,
    });

    assert.equal(tokens.access_token, "acc-from-http-server");
    assert.equal(consumePkceTransaction(), null, "Transação PKCE deve ser consumida uma única vez");

    const payload = await verifyIdTokenWithJwks({
      idToken: tokens.id_token!,
      jwksUri: `${baseUrl}/jwks`,
      issuer: baseUrl,
      audience: "viagem-rastreada-web",
      expectedNonce: tokens.expectedNonce,
    });
    assert.equal(payload.sub, "sub-123");
  });

  it("rejeita state incorreto na troca PKCE", async () => {
    savePkceTransaction({ state: "expected-state", nonce: "n-1", codeVerifier: "v-1" });
    await assert.rejects(
      () =>
        exchangePkceCodeForTokens({
          tokenEndpoint: `${baseUrl}/token`,
          clientId: "viagem-rastreada-web",
          redirectUri: "http://localhost:5173/login",
          code: "code-1",
          returnedState: "wrong-state",
        }),
      /Estado OIDC inválido/,
    );
  });

  it("rejeita nonce incorreto, assinatura inválida, issuer incorreto, audience incorreta e token expirado", async () => {
    const validToken = await new SignJWT({ nonce: "real-nonce" })
      .setProtectedHeader({ alg: "RS256", kid: "test-kid-1" })
      .setIssuer(baseUrl)
      .setAudience("viagem-rastreada-web")
      .setSubject("sub-123")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);

    await assert.rejects(
      () =>
        verifyIdTokenWithJwks({
          idToken: validToken,
          jwksUri: `${baseUrl}/jwks`,
          issuer: baseUrl,
          audience: "viagem-rastreada-web",
          expectedNonce: "wrong-nonce",
        }),
      /Nonce inválido/,
    );

    const badSigToken = await new SignJWT({ nonce: "real-nonce" })
      .setProtectedHeader({ alg: "RS256", kid: "test-kid-1" })
      .setIssuer(baseUrl)
      .setAudience("viagem-rastreada-web")
      .setSubject("sub-123")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(otherPrivateKey);

    await assert.rejects(() =>
      verifyIdTokenWithJwks({
        idToken: badSigToken,
        jwksUri: `${baseUrl}/jwks`,
        issuer: baseUrl,
        audience: "viagem-rastreada-web",
      }),
    );

    await assert.rejects(() =>
      verifyIdTokenWithJwks({
        idToken: validToken,
        jwksUri: `${baseUrl}/jwks`,
        issuer: "https://issuer-incorreto.local",
        audience: "viagem-rastreada-web",
      }),
    );

    await assert.rejects(() =>
      verifyIdTokenWithJwks({
        idToken: validToken,
        jwksUri: `${baseUrl}/jwks`,
        issuer: baseUrl,
        audience: "audience-incorreta",
      }),
    );

    const expiredToken = await new SignJWT({ nonce: "real-nonce" })
      .setProtectedHeader({ alg: "RS256", kid: "test-kid-1" })
      .setIssuer(baseUrl)
      .setAudience("viagem-rastreada-web")
      .setSubject("sub-123")
      .setIssuedAt(Math.floor(Date.now() / 1000) - 600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(privateKey);

    await assert.rejects(() =>
      verifyIdTokenWithJwks({
        idToken: expiredToken,
        jwksUri: `${baseUrl}/jwks`,
        issuer: baseUrl,
        audience: "viagem-rastreada-web",
      }),
    );

    await assert.rejects(
      () =>
        verifyIdTokenWithJwks({
          idToken: "",
          jwksUri: "",
          issuer: "",
          audience: "viagem-rastreada-web",
        }),
      /ausente para validação/,
    );
  });

  it("revoga refresh token no servidor HTTP, valida post_logout_redirect_uri e monta URL SSO com id_token_hint", async () => {
    const ok = await revokeRefreshToken({
      revocationEndpoint: `${baseUrl}/revoke`,
      clientId: "viagem-rastreada-web",
      refreshToken: "ref-to-revoke",
    });
    assert.equal(ok, true);
    assert.equal(lastRevokedToken, "ref-to-revoke");

    const allowed = resolveAllowedPostLogoutRedirectUri("http://localhost:5173/login", "http://localhost:5173");
    assert.equal(allowed, "http://localhost:5173/login");

    const blockedExternal = resolveAllowedPostLogoutRedirectUri("https://evil.example/steal", "http://localhost:5173");
    assert.equal(blockedExternal, "http://localhost:5173/");

    const ssoUrl = buildSsoLogoutUrl({
      endSessionEndpoint: `${baseUrl}/logout`,
      postLogoutRedirectUri: allowed,
      idTokenHint: "id-token-hint-123",
    });
    assert.match(ssoUrl, /id_token_hint=id-token-hint-123/);
    assert.match(ssoUrl, /post_logout_redirect_uri=http%3A%2F%2Flocalhost%3A5173%2Flogin/);
  });
});
