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

interface ConnectedDriverOption {
  id: string;
  status: string;
  driverProfileId?: string;
  driver?: {
    id?: string;
    displayName: string | null;
    username: string | null;
    isOnline?: boolean;
  } | null;
  driverProfile?: {
    id?: string;
    displayName: string | null;
    username: string | null;
    isOnline?: boolean;
  } | null;
}

export function CustomerServiceRequestsPanel({ getToken }: { getToken: () => string | null }) {
  const [requests, setRequests] = useState<ServiceRequestItem[]>([]);
  const [connectedDrivers, setConnectedDrivers] = useState<ConnectedDriverOption[]>([]);
  const [driverProfileId, setDriverProfileId] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [dropoffAddress, setDropoffAddress] = useState("");
  const [pickupSuggestions, setPickupSuggestions] = useState<Array<{ formattedAddress: string; lat: number; lng: number; precisionLevel: string }>>([]);
  const [dropoffSuggestions, setDropoffSuggestions] = useState<Array<{ formattedAddress: string; lat: number; lng: number; precisionLevel: string }>>([]);
  const [pickupPrecision, setPickupPrecision] = useState<string | null>(null);
  const [dropoffPrecision, setDropoffPrecision] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quote, setQuote] = useState<{
    distanceKm: number;
    routesCount: number;
    pricingMode: string;
    pricePerKmCents: number;
    estimatedPriceCents: number | null;
  } | null>(null);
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
      const [reqRes, connRes] = await Promise.all([
        fetch("/service-requests/sent", { headers: authHeaders() }),
        fetch("/driver-network/connections", { headers: authHeaders() }),
      ]);
      const data = await reqRes.json();
      if (!reqRes.ok) throw new Error(data.message ?? "Erro ao carregar solicitações.");
      setRequests(data.serviceRequests ?? []);

      if (connRes.ok) {
        const connData = await connRes.json();
        const accepted = (Array.isArray(connData.connections) ? connData.connections : []).filter(
          (c: ConnectedDriverOption) => c.status === "ACCEPTED",
        );
        setConnectedDrivers(accepted);
        const firstId = accepted[0]?.driver?.id ?? accepted[0]?.driverProfile?.id ?? accepted[0]?.driverProfileId ?? "";
        if (firstId && !driverProfileId) {
          setDriverProfileId(firstId);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar solicitações.");
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const drvId = (driverProfileId ?? "").trim();
    const orig = pickupAddress.trim();
    const dest = dropoffAddress.trim();
    if (!drvId || orig.length < 3 || dest.length < 3) {
      setQuote(null);
      setQuoteError(null);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setQuoteLoading(true);
      setQuoteError(null);
      try {
        const res = await fetch("/service-requests/quote", {
          method: "POST",
          headers: authHeaders(),
          signal: controller.signal,
          body: JSON.stringify({ driverProfileId: drvId, pickupAddress: orig, dropoffAddress: dest }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message ?? "Não foi possível calcular a rota.");
        setQuote(data.quote ?? null);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setQuote(null);
        setQuoteError(err instanceof Error ? err.message : "Erro ao calcular rota.");
      } finally {
        setQuoteLoading(false);
      }
    }, 600);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [authHeaders, driverProfileId, pickupAddress, dropoffAddress]);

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
        {connectedDrivers.length === 0 ? (
          <div style={{ padding: 10, borderRadius: 6, background: "#f8fafc", border: "1px solid #e2e8f0", fontSize: 13, color: "#64748b" }}>
            Nenhum motorista conectado. Acesse a aba <strong>Conectar</strong> para adicionar um motorista.
          </div>
        ) : (
          <select
            value={driverProfileId}
            onChange={(e) => setDriverProfileId(e.target.value)}
            required
            style={{ padding: 10, borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff" }}
          >
            {connectedDrivers.map((c) => {
              const drv = c.driver ?? c.driverProfile;
              const id = drv?.id ?? c.driverProfileId ?? "";
              const label = drv?.displayName ?? drv?.username ?? "Motorista conectado";
              const onlineTag = drv?.isOnline ? " · Online" : "";
              return (
                <option key={c.id} value={id}>
                  {label}{onlineTag}
                </option>
              );
            })}
          </select>
        )}
        <div style={{ position: "relative" }}>
          <input
            type="text"
            value={pickupAddress}
            onChange={(e) => {
              const val = e.target.value;
              setPickupAddress(val);
              setPickupPrecision(null);
              if (val.trim().length < 3) {
                setPickupSuggestions([]);
                return;
              }
              const token = getToken();
              fetch(`/service-requests/address-suggestions?q=${encodeURIComponent(val.trim())}`, {
                headers: token ? { Authorization: `Bearer ${token}` } : {},
              })
                .then((r) => (r.ok ? r.json() : { suggestions: [] }))
                .then((d) => setPickupSuggestions(d.suggestions ?? []))
                .catch(() => setPickupSuggestions([]));
            }}
            placeholder="Endereço de retirada"
            required
            style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", boxSizing: "border-box" }}
          />
          {pickupPrecision && (
            <span style={{ fontSize: 11, color: pickupPrecision === "EXACT_ADDRESS" ? "#0f766e" : "#b45309" }}>
              {pickupPrecision === "EXACT_ADDRESS" ? "ENDEREÇO CONFIRMADO" : "LOCALIZAÇÃO APROXIMADA"}
            </span>
          )}
          {pickupSuggestions.length > 0 && (
            <div style={{ border: "1px solid #cbd5e1", borderRadius: 6, background: "#fff", marginTop: 2, maxHeight: 150, overflowY: "auto" }}>
              {pickupSuggestions.map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setPickupAddress(s.formattedAddress);
                    setPickupPrecision(s.precisionLevel);
                    setPickupSuggestions([]);
                  }}
                  style={{ display: "block", width: "100%", textAlign: "left", padding: "6px 8px", border: "none", borderBottom: "1px solid #f1f5f9", background: "transparent", cursor: "pointer", fontSize: 12 }}
                >
                  {s.formattedAddress}
                </button>
              ))}
            </div>
          )}
        </div>
        <div style={{ position: "relative" }}>
          <input
            type="text"
            value={dropoffAddress}
            onChange={(e) => {
              const val = e.target.value;
              setDropoffAddress(val);
              setDropoffPrecision(null);
              if (val.trim().length < 3) {
                setDropoffSuggestions([]);
                return;
              }
              const token = getToken();
              fetch(`/service-requests/address-suggestions?q=${encodeURIComponent(val.trim())}`, {
                headers: token ? { Authorization: `Bearer ${token}` } : {},
              })
                .then((r) => (r.ok ? r.json() : { suggestions: [] }))
                .then((d) => setDropoffSuggestions(d.suggestions ?? []))
                .catch(() => setDropoffSuggestions([]));
            }}
            placeholder="Endereço de destino"
            required
            style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", boxSizing: "border-box" }}
          />
          {dropoffPrecision && (
            <span style={{ fontSize: 11, color: dropoffPrecision === "EXACT_ADDRESS" ? "#0f766e" : "#b45309" }}>
              {dropoffPrecision === "EXACT_ADDRESS" ? "ENDEREÇO CONFIRMADO" : "LOCALIZAÇÃO APROXIMADA"}
            </span>
          )}
          {dropoffSuggestions.length > 0 && (
            <div style={{ border: "1px solid #cbd5e1", borderRadius: 6, background: "#fff", marginTop: 2, maxHeight: 150, overflowY: "auto" }}>
              {dropoffSuggestions.map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setDropoffAddress(s.formattedAddress);
                    setDropoffPrecision(s.precisionLevel);
                    setDropoffSuggestions([]);
                  }}
                  style={{ display: "block", width: "100%", textAlign: "left", padding: "6px 8px", border: "none", borderBottom: "1px solid #f1f5f9", background: "transparent", cursor: "pointer", fontSize: 12 }}
                >
                  {s.formattedAddress}
                </button>
              ))}
            </div>
          )}
        </div>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Observações (opcional)"
          style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }}
        />
        {quoteLoading && <div style={{ fontSize: 12, color: "#64748b" }}>Calculando rota e estimativa...</div>}
        {quoteError && <div style={{ fontSize: 12, color: "#b45309" }}>{quoteError}</div>}
        {quote && (
          <div style={{ padding: 10, borderRadius: 8, background: "#f0fdf4", border: "1px solid #bbf7d0", fontSize: 13, color: "#0f172a", display: "grid", gap: 4 }}>
            <div><strong>Distância de referência:</strong> {quote.distanceKm.toFixed(2)} km ({quote.routesCount} rota{quote.routesCount > 1 ? "s" : ""})</div>
            <div>
              <strong>Estimativa:</strong>{" "}
              {quote.estimatedPriceCents !== null
                ? `R$ ${(quote.estimatedPriceCents / 100).toFixed(2).replace(".", ",")} (R$ ${(quote.pricePerKmCents / 100).toFixed(2).replace(".", ",")}/km)`
                : "A combinar com o motorista"}
            </div>
          </div>
        )}
        <button type="submit" disabled={loading} style={{ padding: 10, borderRadius: 6, background: "#059669", color: "#fff", border: "none", fontWeight: 600 }}>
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
