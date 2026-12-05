import { useState, type FormEvent } from "react";
import { createApiClient, type DeliveryRecord, type DeliveryTrackingResponse } from "@viagem-segura/api-client";
import { formatDeliveryStatusLabel } from "./CustomerDelivery";
import { CustomerInvitePanel } from "./CustomerInvitePanel";
import { CustomerServiceRequestsPanel } from "./CustomerServiceRequestsPanel";

let customerToken: string | null = null;
const api = createApiClient({
  baseUrl: import.meta.env.VITE_API_URL ?? "",
  getToken: () => customerToken,
  onUnauthorized: () => {
    customerToken = null;
  },
});

export function CustomerApp() {
  const [tokenInput, setTokenInput] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [tracking, setTracking] = useState<DeliveryTrackingResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    customerToken = tokenInput.trim();
    try {
      await api.getMe();
      const res = await api.listDeliveries({ limit: 20 });
      setDeliveries(res.deliveries);
      if (res.deliveries[0]) {
        const trk = await api.getDeliveryTracking(res.deliveries[0].id);
        setTracking(trk);
      }
      setAuthenticated(true);
    } catch (err) {
      customerToken = null;
      setError(err instanceof Error ? err.message : "Falha na autenticação.");
    } finally {
      setLoading(false);
    }
  }

  if (!authenticated) {
    return (
      <div style={{ maxWidth: 420, margin: "40px auto", padding: 24, background: "#fff", borderRadius: 12, border: "1px solid #e2e8f0" }}>
        <h1 style={{ margin: "0 0 8px", fontSize: 20, color: "#0f172a" }}>Viagem Rastreada</h1>
        <p style={{ margin: "0 0 16px", fontSize: 13, color: "#64748b" }}>Acompanhe suas entregas autorizadas.</p>
        <form onSubmit={handleLogin} style={{ display: "grid", gap: 12 }}>
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Token OIDC Bearer"
            required
            style={{ padding: 10, borderRadius: 6, border: "1px solid #cbd5e1" }}
          />
          {error && <div style={{ color: "#b91c1c", fontSize: 13 }}>{error}</div>}
          <button type="submit" disabled={loading} style={{ padding: 10, borderRadius: 6, background: "#0284c7", color: "#fff", border: "none", fontWeight: 600 }}>
            {loading ? "Validando..." : "Acessar Entregas"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 480, margin: "0 auto", minHeight: "100vh", background: "#f8fafc" }}>
      <header style={{ padding: "14px 16px", background: "#0f172a", color: "#fff", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <strong style={{ fontSize: 15 }}>Viagem Rastreada — Cliente</strong>
        <button
          type="button"
          onClick={() => {
            customerToken = null;
            setAuthenticated(false);
          }}
          style={{ background: "transparent", color: "#94a3b8", border: "1px solid #334155", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}
        >
          Sair
        </button>
      </header>

      <main style={{ padding: 16, display: "grid", gap: 12 }}>
        <CustomerInvitePanel getToken={() => customerToken} />
        <CustomerServiceRequestsPanel getToken={() => customerToken} />
        {deliveries.length === 0 ? (
          <div style={{ background: "#fff", padding: 16, borderRadius: 10, border: "1px solid #e2e8f0", color: "#64748b" }}>
            Nenhuma entrega encontrada para sua conta.
          </div>
        ) : (
          deliveries.map((d) => (
            <div key={d.id} style={{ background: "#fff", padding: 16, borderRadius: 10, border: "1px solid #e2e8f0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <strong>{d.trackingCode}</strong>
                <span style={{ fontSize: 12, fontWeight: 600, color: "#0284c7" }}>{formatDeliveryStatusLabel(d.status)}</span>
              </div>
              <p style={{ margin: "0 0 4px", fontSize: 13 }}><strong>Coleta:</strong> {d.pickupAddress}</p>
              <p style={{ margin: "0 0 8px", fontSize: 13 }}><strong>Destino:</strong> {d.dropoffAddress}</p>
              {tracking?.lastLocation && (
                <p style={{ margin: 0, fontSize: 12, color: "#087F70" }}>
                  Última posição GPS: {tracking.lastLocation.latitude.toFixed(5)}, {tracking.lastLocation.longitude.toFixed(5)}
                </p>
              )}
            </div>
          ))
        )}
      </main>
    </div>
  );
}
