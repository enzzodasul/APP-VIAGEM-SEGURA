import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Badge, Button, Card, EmptyState, ErrorState, Input, Loading, type BadgeTone } from "../components/ui";
import { CommercialServiceRequestsSection } from "../components/CommercialServiceRequestsSection";
import { getApiToken } from "../services/api";

interface CommercialMember {
  id: string;
  driverProfileId: string;
  status: string;
  joinedAt: string;
  driver: {
    username: string | null;
    displayName: string | null;
    serviceRegion: string | null;
    vehicleType: string;
  } | null;
}

interface CommercialInvite {
  id: string;
  driverProfileId: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "REVOKED" | "EXPIRED";
  expiresAt: string;
  createdAt: string;
}

function inviteTone(status: CommercialInvite["status"]): BadgeTone {
  switch (status) {
    case "ACCEPTED":
      return "success";
    case "PENDING":
      return "info";
    case "REJECTED":
    case "REVOKED":
    case "EXPIRED":
      return "danger";
  }
}

export function CommercialNetworkPage() {
  const [members, setMembers] = useState<CommercialMember[]>([]);
  const [invites, setInvites] = useState<CommercialInvite[]>([]);
  const [username, setUsername] = useState("");
  const [loading, setLoading] = useState(true);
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

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [mRes, iRes] = await Promise.all([
        fetch("/commercial-network/members", { headers: authHeaders() }),
        fetch("/commercial-network/invites", { headers: authHeaders() }),
      ]);
      const mData = await mRes.json();
      const iData = await iRes.json();
      if (!mRes.ok) throw new Error(mData.message ?? "Erro ao carregar participantes.");
      if (!iRes.ok) throw new Error(iData.message ?? "Erro ao carregar convites.");
      setMembers(mData.members ?? []);
      setInvites(iData.invites ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar rede de motoristas.");
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleInvite(e: FormEvent) {
    e.preventDefault();
    if (!username.trim()) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/commercial-network/invites", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ username: username.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Não foi possível enviar o convite.");
      setUsername("");
      setFeedback("Convite comercial enviado com sucesso.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao enviar convite.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRevoke(id: string) {
    if (!window.confirm("Deseja realmente revogar este convite pendente?")) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/commercial-network/invites/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Falha ao revogar convite.");
      setFeedback("Convite revogado.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao revogar convite.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemoveMember(driverProfileId: string) {
    if (!window.confirm("Deseja remover este motorista da rede comercial da organização?")) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/commercial-network/members/${encodeURIComponent(driverProfileId)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Falha ao remover participante.");
      setFeedback("Participante removido da rede comercial.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao remover participante.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <Loading label="Carregando rede de motoristas..." />;

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <h1 style={{ margin: 0, fontSize: 22 }}>Rede de Motoristas</h1>

      {error && <ErrorState message={error} onRetry={load} />}
      {feedback && (
        <div role="status" style={{ padding: "10px 14px", borderRadius: 8, background: "#dcfce7", color: "#15803d", fontSize: 14 }}>
          {feedback}
        </div>
      )}

      <Card title="Convidar Motorista">
        <form onSubmit={handleInvite} style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <Input
            label="Username do Motorista"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="ex: carlos.entregas"
            required
          />
          <Button type="submit" disabled={submitting} style={{ marginBottom: 14 }}>
            {submitting ? "Enviando..." : "Enviar Convite"}
          </Button>
        </form>
      </Card>

      <Card title={`Participantes Ativos (${members.length})`}>
        {members.length === 0 ? (
          <EmptyState title="Nenhum motorista ativo" description="Envie um convite acima para formar sua rede comercial." />
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 10 }}>
            {members.map((m) => (
              <li
                key={m.id}
                style={{
                  padding: 12,
                  borderRadius: 8,
                  border: "1px solid var(--vs-color-border)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <strong>{m.driver?.displayName ?? `@${m.driver?.username ?? m.driverProfileId}`}</strong>
                  {m.driver?.username && (
                    <span style={{ marginLeft: 8, fontSize: 13, color: "var(--vs-color-muted)" }}>@{m.driver.username}</span>
                  )}
                  <div style={{ fontSize: 12, color: "var(--vs-color-muted)", marginTop: 4 }}>
                    Veículo: {m.driver?.vehicleType ?? "—"} • Região: {m.driver?.serviceRegion ?? "Não informada"}
                  </div>
                </div>
                <Button variant="danger" type="button" disabled={submitting} onClick={() => void handleRemoveMember(m.driverProfileId)}>
                  Remover
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={`Convites Enviados (${invites.length})`}>
        {invites.length === 0 ? (
          <EmptyState title="Nenhum convite enviado" />
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 8 }}>
            {invites.map((inv) => (
              <li
                key={inv.id}
                style={{
                  padding: 10,
                  borderRadius: 8,
                  border: "1px solid var(--vs-color-border)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <div>
                  <Badge tone={inviteTone(inv.status)}>{inv.status}</Badge>
                  <span style={{ marginLeft: 10, fontSize: 12, color: "var(--vs-color-muted)" }}>
                    Expira em {new Date(inv.expiresAt).toLocaleString("pt-BR")}
                  </span>
                </div>
                {inv.status === "PENDING" && (
                  <Button variant="secondary" type="button" disabled={submitting} onClick={() => void handleRevoke(inv.id)}>
                    Revogar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <CommercialServiceRequestsSection members={members} />
    </div>
  );
}
