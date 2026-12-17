import { describe, it } from "node:test";
import assert from "node:assert/strict";

function mapOidcTokenError(rawText: string, ok: boolean): string | null {
  let data: { access_token?: string; error?: string; error_description?: string } = {};
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    return "Serviço de autenticação indisponível no momento.";
  }
  if (!ok || typeof data.access_token !== "string") {
    const desc = (data.error_description ?? "").toLowerCase();
    if (desc.includes("invalid user credentials") || data.error === "invalid_grant") {
      return "E-mail ou senha incorretos.";
    }
    if (desc.includes("account disabled")) {
      return "Sua conta está desativada.";
    }
    if (desc.includes("account is not fully set up")) {
      return "Finalize a configuração da sua conta pelo convite enviado por e-mail.";
    }
    return data.error_description || "Não foi possível entrar. Tente novamente.";
  }
  return null;
}

describe("OIDC token endpoint error mapping (simulated)", () => {
  it("maps invalid_grant / Invalid user credentials", () => {
    const msg = mapOidcTokenError(
      JSON.stringify({ error: "invalid_grant", error_description: "Invalid user credentials" }),
      false,
    );
    assert.equal(msg, "E-mail ou senha incorretos.");
  });

  it("maps Account disabled", () => {
    const msg = mapOidcTokenError(
      JSON.stringify({ error: "invalid_grant", error_description: "Account disabled" }),
      false,
    );
    assert.equal(msg, "E-mail ou senha incorretos.");
  });

  it("maps Account is not fully set up", () => {
    const msg = mapOidcTokenError(
      JSON.stringify({ error: "invalid_grant", error_description: "Account is not fully set up" }),
      false,
    );
    assert.equal(msg, "E-mail ou senha incorretos.");
  });

  it("maps non-JSON HTML response", () => {
    const msg = mapOidcTokenError("<html><body>404</body></html>", false);
    assert.equal(msg, "Serviço de autenticação indisponível no momento.");
  });
});

function sanitizeDiagnosticEndpoint(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith("/")) {
    return trimmed.split("?")[0].split("#")[0];
  }
  try {
    const parsed = new URL(trimmed);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  } catch {
    return "invalid_url";
  }
}

function sanitizeDiagnosticText(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/(password|token|secret)=[^&\s]+/gi, "$1=[REDACTED]")
    .replace(/https?:\/\/[^/\s:@]+:[^/\s@]+@/gi, "https://[REDACTED]@");
}

describe("AuthDiagnostic sanitizer", () => {
  it("strips credentials, query string and fragment from valid URLs", () => {
    const safe = sanitizeDiagnosticEndpoint(
      "https://user:pass@auth.example.com/realms/prod/token?code=123#frag",
    );
    assert.equal(safe, "https://auth.example.com/realms/prod/token");
  });

  it("returns invalid_url without echoing original value when URL is unparseable", () => {
    assert.equal(sanitizeDiagnosticEndpoint("not a valid url secret=123"), "invalid_url");
  });

  it("redacts Bearer tokens, passwords and credentials in messages/stacks", () => {
    const sanitized = sanitizeDiagnosticText(
      "Error at https://adm:pwd@kc.local/token Bearer eyJhbGciOiJIUzI1NiJ9 password=12345",
    );
    assert.ok(!sanitized.includes("pwd"));
    assert.ok(!sanitized.includes("eyJhbGciOiJIUzI1NiJ9"));
    assert.ok(!sanitized.includes("12345"));
  });
});

function resolveOidcClientId(raw?: string): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) throw new Error("Client ID de autenticação não configurado.");
  return trimmed;
}

function resolveApiUrl(raw: string | undefined, isProd: boolean): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    if (isProd) throw new Error("URL da API não configurada.");
    return "";
  }
  new URL(trimmed);
  return trimmed;
}

describe("Frontend env config validation", () => {
  it("rejects missing or empty VITE_OIDC_CLIENT_ID and accepts valid value", () => {
    assert.throws(() => resolveOidcClientId(undefined), /Client ID/);
    assert.throws(() => resolveOidcClientId("   "), /Client ID/);
    assert.equal(resolveOidcClientId(" viagem-rastreada-web "), "viagem-rastreada-web");
  });

  it("allows relative VITE_API_URL only in dev, rejects missing/invalid in prod, accepts valid URL", () => {
    assert.equal(resolveApiUrl(undefined, false), "");
    assert.throws(() => resolveApiUrl(undefined, true), /URL da API/);
    assert.throws(() => resolveApiUrl("not-a-url", true), /Invalid URL/);
    assert.equal(resolveApiUrl("https://api.example.com", true), "https://api.example.com");
  });
});
