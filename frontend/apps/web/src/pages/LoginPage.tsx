import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Button, ErrorState, Input } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";

export function LoginPage() {
  const { session, loginWithToken, loginWithOidcTokens, loading, error } = useAuth();
  const [mode, setMode] = useState<"credentials" | "token">("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [oidcLoading, setOidcLoading] = useState(false);
  const [oidcError, setOidcError] = useState<string | null>(null);
  const navigate = useNavigate();

  if (session) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleCredentialsSubmit(e: FormEvent) {
    e.preventDefault();
    setOidcLoading(true);
    setOidcError(null);
    try {
      const body = new URLSearchParams({
        grant_type: "password",
        client_id: import.meta.env.VITE_OIDC_CLIENT_ID ?? "viagem-rastreada-web",
        username: email.trim(),
        password,
      });

      const tokenEndpoint = import.meta.env.VITE_OIDC_TOKEN_URL ?? "/oidc/token";
      const res = await fetch(tokenEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      });

      const data = await res.json();
      if (!res.ok || typeof data.access_token !== "string") {
        throw new Error(data.error_description ?? "Credenciais inválidas ou provedor OIDC indisponível.");
      }

      const ok = await loginWithOidcTokens(data.access_token, data.refresh_token, data.expires_in);
      if (ok) {
        navigate("/dashboard", { replace: true });
      }
    } catch (err) {
      setOidcError(err instanceof Error ? err.message : "Falha ao autenticar no provedor OIDC.");
    } finally {
      setOidcLoading(false);
    }
  }

  async function handleTokenSubmit(e: FormEvent) {
    e.preventDefault();
    setOidcError(null);
    const ok = await loginWithToken(token);
    if (ok) {
      navigate("/dashboard", { replace: true });
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
        background: "#0b1120",
      }}
    >
      {/* Painel de Identidade SaaS */}
      <div
        style={{
          padding: "48px 40px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "linear-gradient(145deg, #0f172a 0%, #0b1120 60%, #082f49 100%)",
          color: "#f8fafc",
        }}
      >
        <div>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 10, marginBottom: 32 }}>
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: "50%",
                background: "#06b6d4",
                boxShadow: "0 0 12px #06b6d4",
              }}
            />
            <span style={{ fontWeight: 700, letterSpacing: "0.06em", fontSize: 15, color: "#38bdf8" }}>
              VIAGEM RASTREADA
            </span>
          </div>

          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: "0 0 16px", fontWeight: 700 }}>
            Gestão e Rastreamento de Entregas em Tempo Real
          </h1>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: "#94a3b8", maxWidth: 460 }}>
            Plataforma operacional multiempresa com controle de acesso por organização, ciclo de vida auditável e telemetria GPS.
          </p>
        </div>

        <div style={{ marginTop: 32, fontSize: 13, color: "#64748b" }}>
          Sessão validada diretamente no servidor via <code>GET /me</code> e mantida exclusivamente em memória.
        </div>
      </div>

      {/* Painel de Autenticação */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "32px 24px",
          background: "#f8fafc",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: 420,
            background: "#ffffff",
            borderRadius: 12,
            padding: 32,
            border: "1px solid #e2e8f0",
            boxShadow: "0 10px 25px rgba(15, 23, 42, 0.06)",
          }}
        >
          <h2 style={{ margin: "0 0 6px", fontSize: 22, color: "#0f172a" }}>Acessar Painel</h2>
          <p style={{ margin: "0 0 18px", fontSize: 14, color: "#64748b" }}>
            Autentique-se com seu provedor OIDC (Keycloak) ou informe um Bearer JWT.
          </p>

          <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
            <button
              type="button"
              onClick={() => setMode("credentials")}
              style={{
                flex: 1,
                padding: "8px 12px",
                borderRadius: 6,
                border: "1px solid #cbd5e1",
                background: mode === "credentials" ? "#0284c7" : "#f8fafc",
                color: mode === "credentials" ? "#ffffff" : "#475569",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              E-mail e Senha
            </button>
            <button
              type="button"
              onClick={() => setMode("token")}
              style={{
                flex: 1,
                padding: "8px 12px",
                borderRadius: 6,
                border: "1px solid #cbd5e1",
                background: mode === "token" ? "#0284c7" : "#f8fafc",
                color: mode === "token" ? "#ffffff" : "#475569",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Token JWT
            </button>
          </div>

          {mode === "credentials" ? (
            <form onSubmit={handleCredentialsSubmit}>
              <Input
                label="E-mail"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="dev.admin@viagemrastreada.local"
                required
              />
              <Input
                label="Senha"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Sua senha OIDC"
                required
              />

              {(oidcError || error) && (
                <div style={{ marginBottom: 16 }}>
                  <ErrorState message={oidcError ?? error ?? ""} />
                </div>
              )}

              <Button
                type="submit"
                disabled={oidcLoading || loading}
                style={{
                  width: "100%",
                  background: "#0284c7",
                  borderColor: "#0284c7",
                  padding: "11px 16px",
                  fontSize: 15,
                }}
              >
                {oidcLoading || loading ? "Autenticando..." : "Entrar com OIDC"}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleTokenSubmit}>
              <Input
                label="Token OIDC (Bearer JWT)"
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Cole o JWT emitido pelo provedor OIDC"
                autoComplete="off"
                required
              />

              {error && (
                <div style={{ marginBottom: 16 }}>
                  <ErrorState message={error} />
                </div>
              )}

              <Button
                type="submit"
                disabled={loading}
                style={{
                  width: "100%",
                  background: "#0284c7",
                  borderColor: "#0284c7",
                  padding: "11px 16px",
                  fontSize: 15,
                }}
              >
                {loading ? "Validando sessão..." : "Entrar com Token"}
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
