import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Badge, Button, Card, EmptyState, ErrorState, Input, type BadgeTone } from "./ui";
import { getApiToken } from "../services/api";

export interface CommercialMemberOption {
  id: string;
  driverProfileId: string;
  status: string;
  driver: {
    username: string | null;
    displayName: string | null;
  } | null;
}

interface CommercialServiceRequestItem {
  id: string;
  driverProfileId: string;
  origin: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED" | "EXPIRED";
  pickupAddress: string;
  dropoffAddress: string;
  notes: string | null;
  createdAt: string;
}

function requestTone(status: CommercialServiceRequestItem["status"]): BadgeTone {
  switch (status) {
    case "ACCEPTED":
      return "success";
    case "PENDING":
      return "info";
    case "REJECTED":
    case "CANCELLED":
    case "EXPIRED":
      return "danger";
  }
}

export function CommercialServiceRequestsSection({ members }: { members: CommercialMemberOption[] }) {
  const activeMembers = members.filter((m) => m.status === "ACTIVE");
  const [driverProfileId, setDriverProfileId] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [dropoffAddress, setDropoffAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [requests, setRequests] = useState<CommercialServiceRequestItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const authHeaders = useCallback(() => {
    const token = getApiToken();
    return {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, []);

  const loadSent = useCallback(async () => {
    try {
      const res = await fetch("/service-requests/sent", { headers: authHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Erro ao carregar solicitações enviadas.");
      setRequests(data.serviceRequests ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar solicitações enviadas.");
    }
  }, [authHeaders]);

  useEffect(() => {
    void loadSent();
  }, [loadSent]);

  useEffect(() => {
    if (!driverProfileId && activeMembers[0]) {
      setDriverProfileId(activeMembers[0].driverProfileId);
    }
  }, [activeMembers, driverProfileId]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!driverProfileId) {
      setError("Selecione um motorista ativo da rede comercial.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/service-requests", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          driverProfileId,
          origin: "COMMERCIAL_NETWORK",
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
      if (!res.ok) throw new Error(data.message ?? "Não foi possível enviar solicitação comercial.");
      setPickupAddress("");
      setDropoffAddress("");
      setNotes("");
      setFeedback("Solicitação comercial enviada com sucesso.");
      await loadSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao enviar solicitação comercial.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(id: string) {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/service-requests/${encodeURIComponent(id)}/cancel`, {
        method: "POST",
        headers: authHeaders(),
        body: "{}",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Não foi possível cancelar solicitação.");
      setFeedback("Solicitação cancelada.");
      await loadSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao cancelar solicitação.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Card title="Solicitar Entrega (Rede Comercial)">
        {activeMembers.length === 0 ? (
          <EmptyState title="Nenhum motorista ativo na rede" description="Adicione e aguarde o aceite de um motorista na rede comercial para enviar solicitações." />
        ) : (
          <form onSubmit={handleSubmit} style={{ display: "grid", gap: 12 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 13, fontWeight: 600 }}>
              Motorista autorizado
              <select
                value={driverProfileId}
                onChange={(e) => setDriverProfileId(e.target.value)}
                required
                style={{ padding: 10, borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff" }}
              >
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.driverProfileId}>
                    {m.driver?.displayName ?? m.driver?.username ?? m.driverProfileId}
                  </option>
                ))}
              </select>
            </label>
            <Input
              label="Endereço de coleta"
              value={pickupAddress}
              onChange={(e) => setPickupAddress(e.target.value)}
              placeholder="Ex: Av. Paulista, 1000"
              required
            />
            <Input
              label="Endereço de destino"
              value={dropoffAddress}
              onChange={(e) => setDropoffAddress(e.target.value)}
              placeholder="Ex: Rua Augusta, 500"
              required
            />
            <Input
              label="Observações (opcional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Instruções para o entregador"
            />
            <Button type="submit" disabled={submitting}>
              {submitting ? "Enviando..." : "Enviar Solicitação Comercial"}
            </Button>
          </form>
        )}
        {error && <div style={{ marginTop: 12 }}><ErrorState message={error} /></div>}
        {feedback && <p style={{ margin: "12px 0 0", color: "#15803d", fontSize: 13 }}>{feedback}</p>}
      </Card>

      <Card title={`Solicitações Comerciais Enviadas (${requests.length})`}>
        {requests.length === 0 ? (
          <EmptyState title="Nenhuma solicitação enviada" description="As solicitações enviadas pela organização aparecerão aqui." />
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {requests.map((r) => (
              <div key={r.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #e2e8f0", paddingBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{r.pickupAddress} → {r.dropoffAddress}</div>
                  <div style={{ fontSize: 12, color: "#64748b" }}>{r.origin} · {new Date(r.createdAt).toLocaleString()}</div>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <Badge tone={requestTone(r.status)}>{r.status}</Badge>
                  {r.status === "PENDING" && (
                    <Button variant="secondary" disabled={submitting} onClick={() => void handleCancel(r.id)}>
                      Cancelar
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
