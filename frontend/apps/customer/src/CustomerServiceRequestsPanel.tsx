import { useCallback, useEffect, useState, type FormEvent } from "react";

interface ServiceRequestItem {
  id: string;
  origin: "PERSONAL_NETWORK" | "COMMERCIAL_NETWORK";
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED" | "EXPIRED";
  pickupAddress: string;
  dropoffAddress: string;
  deliveryId?: string | null;
  createdAt: string;
}

export function CustomerServiceRequestsPanel({ getToken }: { getToken: () => string | null }) {
  const [requests, setRequests] = useState<ServiceRequestItem[]>([]);
  const [driverProfileId, setDriverProfileId] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [dropoffAddress, setDropoffAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const authHeaders = useCallback(() => {
    const token = getToken();
    return {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, [getToken]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/service-requests/sent", { headers: authHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Erro ao carregar solicitações.");
      setRequests(data.serviceRequests ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar solicitações.");
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/service-requests", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          driverProfileId: driverProfileId.trim(),
          origin: "PERSONAL_NETWORK",
          pickupAddress: pickupAddress.trim(),
          pickupLatitude: 0,
          pickupLongitude: 0,
          dropoffAddress: dropoffAddress.trim(),
          dropoffLatitude: 0,
          dropoffLongitude: 0,
          notes: notes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Não foi possível enviar solicitação.");
      setPickupAddress("");
      setDropoffAddress("");
      setNotes("");
      setFeedback("Solicitação enviada! Aguarde a resposta do motorista.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao enviar solicitação.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCancel(id: string) {
    if (!window.confirm("Deseja cancelar esta solicitação pendente?")) return;
    setLoading(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/service-requests/${encodeURIComponent(id)}/cancel`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Falha ao cancelar solicitação.");
      setFeedback("Solicitação cancelada.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao cancelar solicitação.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ background: "#fff", padding: 16, borderRadius: 10, border: "1px solid #e2e8f0", display: "grid", gap: 12 }}>
      <h2 style={{ margin: 0, fontSize: 16 }}>Solicitar Serviço</h2>

      <form onSubmit={handleSubmit} style={{ display: "grid", gap: 8 }}>
        <input
          type="text"
          value={driverProfileId}
          onChange={(e) => setDriverProfileId(e.target.value)}
          placeholder="ID do Perfil do Motorista conectado (UUID)"
          required
          style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }}
        />
        <input
          type="text"
          value={pickupAddress}
          onChange={(e) => setPickupAddress(e.target.value)}
          placeholder="Endereço de retirada"
          required
          style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }}
        />
        <input
          type="text"
          value={dropoffAddress}
          onChange={(e) => setDropoffAddress(e.target.value)}
          placeholder="Endereço de destino"
          required
          style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }}
        />
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Observações (opcional)"
          style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }}
        />
        <button type="submit" disabled={loading} style={{ padding: 10, borderRadius: 6, background: "#0284c7", color: "#fff", border: "none", fontWeight: 600 }}>
          {loading ? "Enviando..." : "Enviar Solicitação"}
        </button>
      </form>

      {error && <div style={{ color: "#b91c1c", fontSize: 13 }}>{error}</div>}
      {feedback && <div style={{ color: "#15803d", fontSize: 13 }}>{feedback}</div>}

      <h3 style={{ margin: "4px 0 0", fontSize: 14 }}>Minhas Solicitações ({requests.length})</h3>
      {requests.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>Nenhuma solicitação enviada.</p>
      ) : (
        <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 8 }}>
          {requests.map((sr) => (
            <li key={sr.id} style={{ padding: 10, borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 13 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong>[{sr.status}]</strong>
                {sr.status === "PENDING" && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleCancel(sr.id)}
                    style={{ padding: "4px 10px", borderRadius: 6, background: "#fee2e2", color: "#b91c1c", border: "none", fontSize: 12, fontWeight: 600 }}
                  >
                    Cancelar
                  </button>
                )}
              </div>
              <div style={{ marginTop: 4 }}>
                {sr.pickupAddress} → {sr.dropoffAddress}
              </div>
              {sr.deliveryId && (
                <div style={{ marginTop: 4, fontSize: 12, color: "#15803d" }}>
                  Entrega gerada: <code>{sr.deliveryId}</code>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
