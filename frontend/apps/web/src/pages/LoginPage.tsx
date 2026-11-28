import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Card, ErrorState, Input } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";

export function LoginPage() {
  const { loginWithToken, loading, error } = useAuth();
  const [token, setToken] = useState("");
  const navigate = useNavigate();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const ok = await loginWithToken(token);
    if (ok) {
      navigate("/dashboard", { replace: true });
    }
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ width: "100%", maxWidth: 440 }}>
        <Card title="Viagem Segura — Acesso Operacional">
          <p style={{ marginTop: 0, fontSize: 14, color: "var(--vs-color-muted)" }}>
            Autentique-se com um token OIDC Bearer válido. A sessão é validada diretamente em <code>GET /me</code> e mantida apenas em memória.
          </p>
          <form onSubmit={handleSubmit}>
            <Input
              label="Token OIDC (Bearer JWT)"
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Cole o JWT emitido pelo provedor OIDC"
              required
            />
            {error && (
              <div style={{ marginBottom: 14 }}>
                <ErrorState message={error} />
              </div>
            )}
            <Button type="submit" disabled={loading} style={{ width: "100%" }}>
              {loading ? "Validando sessão..." : "Entrar"}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
