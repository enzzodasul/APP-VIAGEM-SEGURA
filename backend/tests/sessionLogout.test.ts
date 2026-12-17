import { describe, it } from "node:test";
import assert from "node:assert/strict";

function deriveOidcLogoutUrl(tokenUrl: string): string {
  return tokenUrl.trim().replace(/\/token\/?$/, "/logout");
}

function deriveOidcRevocationUrl(tokenUrl: string): string {
  return tokenUrl.trim().replace(/\/token\/?$/, "/revoke");
}

async function performRemoteLogout(
  tokenUrl: string,
  clientId: string,
  refreshToken: string,
  fetchFn: typeof fetch,
): Promise<{ remoteSuccess: boolean }> {
  const logoutUrl = deriveOidcLogoutUrl(tokenUrl);
  try {
    const res = await fetchFn(logoutUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, refresh_token: refreshToken }).toString(),
    });
    return { remoteSuccess: res.ok };
  } catch {
    return { remoteSuccess: false };
  }
}

describe("Phase 2 – Session & OIDC Logout", () => {
  it("derives /logout and /revoke endpoints from token URL", () => {
    const tokenUrl = "https://keycloak-production-771be456.up.railway.app/realms/viagem-rastreada-prod/protocol/openid-connect/token";
    assert.equal(
      deriveOidcLogoutUrl(tokenUrl),
      "https://keycloak-production-771be456.up.railway.app/realms/viagem-rastreada-prod/protocol/openid-connect/logout",
    );
    assert.equal(
      deriveOidcRevocationUrl(tokenUrl),
      "https://keycloak-production-771be456.up.railway.app/realms/viagem-rastreada-prod/protocol/openid-connect/revoke",
    );
  });

  it("reports remoteSuccess=true when Keycloak returns 204", async () => {
    const result = await performRemoteLogout(
      "https://kc.example.com/realms/prod/protocol/openid-connect/token",
      "viagem-rastreada-web",
      "rt-123",
      (async () => new Response(null, { status: 204 })) as typeof fetch,
    );
    assert.equal(result.remoteSuccess, true);
  });

  it("reports remoteSuccess=false when Keycloak is unreachable without throwing", async () => {
    const result = await performRemoteLogout(
      "https://kc.example.com/realms/prod/protocol/openid-connect/token",
      "viagem-rastreada-web",
      "rt-123",
      (async () => {
        throw new Error("Network error");
      }) as typeof fetch,
    );
    assert.equal(result.remoteSuccess, false);
  });
});
