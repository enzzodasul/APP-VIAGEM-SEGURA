import { useCallback, useEffect, useState, type FormEvent } from "react";

interface PublicDriver {
  username: string | null;
  displayName: string | null;
  bio: string | null;
  serviceRegion: string | null;
  vehicleType: string;
  ratingAverage: number | null;
}

export function CustomerInvitePanel({ getToken }: { getToken: () => string | null }) {
  const [codeInput, setCodeInput] = useState("");
  const [driver, setDriver] = useState<PublicDriver | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const authHeaders = useCallback(() => {
    const token = getToken();
    return {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, [getToken]);

  const resolveTokenFromUrl = useCallback(async (token: string) => {
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/driver-invites/${encodeURIComponent(token)}`, { headers: authHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Convite inválido ou expirado.");
      setDriver(data.driver);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao abrir convite.");
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    const match = window.location.pathname.match(/^\/invite\/([^/]+)$/);
    if (match?.[1]) {
      void resolveTokenFromUrl(decodeURIComponent(match[1]));
    }
  }, [resolveTokenFromUrl]);

  async function handleResolveCode(e: FormEvent) {
    e.preventDefault();
    if (!codeInput.trim()) return;
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/driver-invites/resolve", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ code: codeInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Código de convite inválido.");
      setDriver(data.driver);
    } catch (err) {
      setDriver(null);
      setError(err instanceof Error ? err.message : "Falha ao validar código.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestConnection() {
    if (!driver?.username) return;
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/driver-network/connections", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ username: driver.username }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Não foi possível enviar solicitação.");
      setSuccess("Solicitação de conexão enviada! Aguarde a aprovação do motorista.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao solicitar conexão.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ background: "#fff", padding: 16, borderRadius: 10, border: "1px solid #e2e8f0", display: "grid", gap: 12 }}>
      <h2 style={{ margin: 0, fontSize: 16 }}>Conectar com Motorista (Convite)</h2>
      <form onSubmit={handleResolveCode} style={{ display: "flex", gap: 8 }}>
        <input
          type="text"
          value={codeInput}
          onChange={(e) => setCodeInput(e.target.value)}
          placeholder="Código (ex: INV-1234ABCD)"
          style={{ flex: 1, padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }}
        />
        <button type="submit" disabled={loading} style={{ padding: "8px 12px", borderRadius: 6, background: "#0284c7", color: "#fff", border: "none", fontWeight: 600 }}>
          Buscar
        </button>
      </form>

      {error && <div style={{ color: "#b91c1c", fontSize: 13 }}>{error}</div>}
      {success && <div style={{ color: "#15803d", fontSize: 13 }}>{success}</div>}

      {driver && (
        <div style={{ padding: 12, borderRadius: 8, background: "#f8fafc", border: "1px solid #e2e8f0" }}>
          <strong style={{ fontSize: 15 }}>{driver.displayName ?? `@${driver.username}`}</strong>
          {driver.username && <div style={{ fontSize: 12, color: "#64748b" }}>@{driver.username}</div>}
          {driver.bio && <p style={{ margin: "6px 0", fontSize: 13 }}>{driver.bio}</p>}
          {driver.serviceRegion && <p style={{ margin: "4px 0", fontSize: 12, color: "#64748b" }}>Região: {driver.serviceRegion}</p>}
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRequestConnection()}
            style={{ marginTop: 8, padding: "8px 14px", borderRadius: 6, background: "#087F70", color: "#fff", border: "none", fontWeight: 600 }}
          >
            Solicitar Conexão
          </button>
        </div>
      )}
    </div>
  );
}
