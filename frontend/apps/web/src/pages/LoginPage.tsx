import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Button, ErrorState, Input } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";

export function LoginPage() {
  const { session, loginWithToken, loading, error } = useAuth();
  const [token, setToken] = useState("");
  const navigate = useNavigate();

  if (session) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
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
          <p style={{ margin: "0 0 24px", fontSize: 14, color: "#64748b" }}>
            Informe seu token OIDC Bearer para iniciar a sessão operacional.
          </p>

          <form onSubmit={handleSubmit}>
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
              {loading ? "Validando sessão..." : "Entrar no Painel"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
