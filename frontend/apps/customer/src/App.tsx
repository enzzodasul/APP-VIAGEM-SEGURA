import { useEffect, useRef, useState, type FormEvent } from "react";
import { PublicRegisterForm } from "./PublicRegisterForm";
import { io, type Socket } from "socket.io-client";
import { CustomerLiveMap } from "./LiveDeliveryMap";
import { createApiClient, type DeliveryRecord, type DeliveryTrackingResponse } from "@viagem-segura/api-client";
import { formatDeliveryStatusLabel } from "./CustomerDelivery";
import { CustomerInvitePanel } from "./CustomerInvitePanel";
import { CustomerServiceRequestsPanel } from "./CustomerServiceRequestsPanel";
import { DeliveryChatPanel } from "./DeliveryChatPanel";

const CUSTOMER_TOKEN_KEY = "vr_customer_token";
let customerToken: string | null = typeof window !== "undefined" ? sessionStorage.getItem(CUSTOMER_TOKEN_KEY) : null;
function setCustomerToken(token: string | null) {
  customerToken = token;
  if (typeof window !== "undefined") {
    if (token) sessionStorage.setItem(CUSTOMER_TOKEN_KEY, token);
    else sessionStorage.removeItem(CUSTOMER_TOKEN_KEY);
  }
}
const api = createApiClient({
  baseUrl: import.meta.env.VITE_API_URL ?? "",
  getToken: () => customerToken,
  onUnauthorized: () => {
    customerToken = null;
    if (typeof window !== "undefined") sessionStorage.removeItem(CUSTOMER_TOKEN_KEY);
  },
});

export function CustomerApp() {
  const [mode, setMode] = useState<"credentials" | "token">("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [authenticated, setAuthenticated] = useState(Boolean(customerToken));
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [tracking, setTracking] = useState<DeliveryTrackingResponse | null>(null);
  const [socketStatus, setSocketStatus] = useState<string>("Desconectado");
  const [customerTab, setCustomerTab] = useState<"track" | "request" | "connect">("track");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refreshTokenRef = useRef<string | null>(null);
  const refreshTimerRef = useRef<number | null>(null);

  function clearRefreshTimer() {
    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  }

  function scheduleRefresh(refreshToken: string, expiresInSeconds: number) {
    clearRefreshTimer();
    refreshTokenRef.current = refreshToken;
    const delayMs = Math.max(10_000, (expiresInSeconds - 30) * 1000);
    refreshTimerRef.current = window.setTimeout(async () => {
      const currentRefresh = refreshTokenRef.current;
      if (!currentRefresh) return;
      try {
        const tokenEndpoint = import.meta.env.VITE_OIDC_TOKEN_URL ?? "/oidc/token";
        const body = new URLSearchParams({
          grant_type: "refresh_token",
          client_id: import.meta.env.VITE_OIDC_CLIENT_ID ?? "viagem-rastreada-web",
          refresh_token: currentRefresh,
        });
        const res = await fetch(tokenEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: body.toString(),
        });
        const data = (await res.json()) as {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
        };
        if (!res.ok || typeof data.access_token !== "string") {
          throw new Error("Falha ao renovar token OIDC.");
        }
        setCustomerToken(data.access_token);
        if (data.refresh_token) {
          scheduleRefresh(data.refresh_token, data.expires_in ?? 300);
        }
      } catch {
        clearRefreshTimer();
        refreshTokenRef.current = null;
        customerToken = null;
        setAuthenticated(false);
        setError("Sessão expirada. Faça login novamente.");
      }
    }, delayMs);
  }

  useEffect(() => () => clearRefreshTimer(), []);

  useEffect(() => {
    const primaryDeliveryId = (
      deliveries.find((d) => d.status === "IN_TRANSIT") ??
      deliveries.find((d) => d.status === "DISPATCHED") ??
      deliveries[0]
    )?.id;
    if (!authenticated || !primaryDeliveryId || !customerToken) return;

    const socketUrl = import.meta.env.VITE_API_URL || "http://localhost:4000";
    const socket: Socket = io(socketUrl, {
      auth: { token: customerToken },
      transports: ["websocket", "polling"],
    });

    const subscribe = () => {
      setSocketStatus(`Conectado (${socket.id ?? "ok"})`);
      socket.emit("tracking:subscribe", { deliveryId: primaryDeliveryId }, (ack?: { ok?: boolean; error?: string }) => {
        if (ack && ack.ok === false) {
          setSocketStatus(`Erro inscrição: ${ack.error ?? "negado"}`);
        }
      });
    };

    socket.on("connect", subscribe);
    socket.on("connect_error", (err) => {
      setSocketStatus(`Erro conexão: ${err.message}`);
    });
    socket.on("disconnect", (reason) => {
      setSocketStatus(`Desconectado (${reason})`);
    });
    socket.on("tracking:update", (payload: { deliveryId: string; latitude?: number; longitude?: number; lat?: number; lng?: number; capturedAt?: string; receivedAt?: string }) => {
      if (payload.deliveryId !== primaryDeliveryId) return;
      const now = new Date().toISOString();
      setTracking((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          trackingStatus: "ACTIVE",
          lastUpdatedAt: payload.receivedAt ?? now,
          lastLocation: {
            latitude: payload.latitude ?? payload.lat ?? 0,
            longitude: payload.longitude ?? payload.lng ?? 0,
            accuracyM: null,
            capturedAt: payload.capturedAt ?? now,
            receivedAt: payload.receivedAt ?? now,
          },
        };
      });
    });
    socket.on("tracking:closed", (payload: { deliveryId: string }) => {
      if (payload.deliveryId !== primaryDeliveryId) return;
      setTracking((prev) => (prev ? { ...prev, trackingStatus: "CLOSED" } : prev));
    });

    return () => {
      socket.off("connect", subscribe);
      socket.off("tracking:update");
      socket.off("tracking:closed");
      socket.disconnect();
    };
  }, [authenticated, deliveries]);

  async function completeLogin(accessToken: string, refreshToken?: string, expiresIn?: number) {
    setCustomerToken(accessToken.trim());
    await api.getMe();
    const res = await api.listDeliveries({ limit: 20 });
    setDeliveries(res.deliveries);
    const targetDelivery =
      res.deliveries.find((d) => d.status === "IN_TRANSIT") ??
      res.deliveries.find((d) => d.status === "DISPATCHED") ??
      res.deliveries[0];
    if (targetDelivery) {
      const trk = await api.getDeliveryTracking(targetDelivery.id);
      setTracking(trk);
    }
    if (refreshToken) {
      scheduleRefresh(refreshToken, expiresIn ?? 300);
    }
    setAuthenticated(true);
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (mode === "credentials") {
        const tokenEndpoint = import.meta.env.VITE_OIDC_TOKEN_URL ?? "/oidc/token";
        const body = new URLSearchParams({
          grant_type: "password",
          client_id: import.meta.env.VITE_OIDC_CLIENT_ID ?? "viagem-rastreada-web",
          username: email.trim(),
          password,
        });
        const res = await fetch(tokenEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: body.toString(),
        });
        const data = (await res.json()) as {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
          error_description?: string;
        };
        if (!res.ok || typeof data.access_token !== "string") {
          throw new Error(data.error_description ?? "Credenciais inválidas ou provedor OIDC indisponível.");
        }
        await completeLogin(data.access_token, data.refresh_token, data.expires_in);
      } else {
        await completeLogin(tokenInput);
      }
    } catch (err) {
      clearRefreshTimer();
      refreshTokenRef.current = null;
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
        <p style={{ margin: "0 0 12px", fontSize: 13, color: "#64748b" }}>Acompanhe suas entregas autorizadas.</p>
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <button type="button" onClick={() => setMode("credentials")} style={{ flex: 1, padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", background: mode === "credentials" ? "#0284c7" : "#f8fafc", color: mode === "credentials" ? "#fff" : "#475569", fontWeight: 600 }}>
            E-mail e Senha
          </button>
          <button type="button" onClick={() => setMode("token")} style={{ flex: 1, padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", background: mode === "token" ? "#0284c7" : "#f8fafc", color: mode === "token" ? "#fff" : "#475569", fontWeight: 600 }}>
            Token JWT
          </button>
        </div>
        <form onSubmit={handleLogin} style={{ display: "grid", gap: 12 }}>
          {mode === "credentials" ? (
            <>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="E-mail OIDC"
                required
                style={{ padding: 10, borderRadius: 6, border: "1px solid #cbd5e1" }}
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Senha"
                required
                style={{ padding: 10, borderRadius: 6, border: "1px solid #cbd5e1" }}
              />
            </>
          ) : (
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Token OIDC Bearer"
              required
              style={{ padding: 10, borderRadius: 6, border: "1px solid #cbd5e1" }}
            />
          )}
          {error && <div style={{ color: "#b91c1c", fontSize: 13 }}>{error}</div>}
          <button type="submit" disabled={loading} style={{ padding: 10, borderRadius: 6, background: "#0284c7", color: "#fff", border: "none", fontWeight: 600 }}>
            {loading ? "Validando..." : "Acessar Entregas"}
          </button>
        </form>
        <div style={{ marginTop: 14, borderTop: "1px solid #e2e8f0", paddingTop: 12 }}>
          <details>
            <summary style={{ cursor: "pointer", color: "#0284c7", fontSize: 13, fontWeight: 600 }}>
              Não tem conta? Cadastre-se como Cliente
            </summary>
            <div style={{ marginTop: 10 }}>
              <PublicRegisterForm onSuccess={() => {}} />
            </div>
          </details>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 480, margin: "0 auto", minHeight: "100vh", background: "#f8fafc" }}>
      <header style={{ padding: "14px 16px", background: "#0f172a", color: "#fff", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <strong style={{ fontSize: 15, display: "block" }}>Viagem Rastreada</strong>
          <span style={{ fontSize: 11, color: "#94a3b8" }}>Área do Cliente</span>
        </div>
        <button
          type="button"
          onClick={() => {
            customerToken = null;
            setAuthenticated(false);
          }}
          style={{ background: "transparent", color: "#cbd5e1", border: "1px solid #334155", borderRadius: 6, padding: "6px 12px", cursor: "pointer", fontSize: 12 }}
        >
          Sair
        </button>
      </header>

      <nav style={{ display: "flex", gap: 6, padding: "10px 16px", background: "#fff", borderBottom: "1px solid #e2e8f0" }}>
        {[
          { id: "track", label: "Acompanhar" },
          { id: "request", label: "Solicitar" },
          { id: "connect", label: "Conectar" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setCustomerTab(tab.id as "track" | "request" | "connect");
              if (tab.id === "track" && authenticated) {
                void api.listDeliveries({ limit: 20 }).then((res) => setDeliveries(res.deliveries)).catch(() => undefined);
              }
            }}
            style={{
              flex: 1,
              minHeight: 40,
              borderRadius: 8,
              border: "none",
              background: customerTab === tab.id ? "#059669" : "#f1f5f9",
              color: customerTab === tab.id ? "#fff" : "#334155",
              fontWeight: 600,
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <main style={{ padding: 16, display: "grid", gap: 12 }}>
        {customerTab === "connect" && <CustomerInvitePanel getToken={() => customerToken} />}
        {customerTab === "request" && <CustomerServiceRequestsPanel getToken={() => customerToken} />}
        {customerTab === "track" && (deliveries.length === 0 ? (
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
                  Última posição GPS: {tracking.lastLocation.latitude.toFixed(5)}, {tracking.lastLocation.longitude.toFixed(5)} · {new Date(tracking.lastLocation.receivedAt).toLocaleTimeString("pt-BR")}
                </p>
              )}
              <p style={{ margin: "4px 0 0", fontSize: 11, color: "#64748b" }}>
                Tempo real: {socketStatus}
              </p>
              {d.id === (deliveries.find((x) => x.status === "IN_TRANSIT") ?? deliveries.find((x) => x.status === "DISPATCHED") ?? deliveries[0])?.id && (
                <div style={{ marginTop: 12 }}>
                  <CustomerLiveMap
                    driverLat={tracking?.lastLocation?.latitude}
                    driverLng={tracking?.lastLocation?.longitude}
                    destinationLabel={d.dropoffAddress}
                    socketConnected={socketStatus.startsWith("Conectado")}
                    lastUpdatedAt={tracking?.lastLocation?.receivedAt}
                  />
                </div>
              )}
              {d.id === (deliveries.find((x) => x.status === "IN_TRANSIT") ?? deliveries.find((x) => x.status === "DISPATCHED") ?? deliveries[0])?.id && (
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid #e2e8f0" }}>
                  <strong style={{ display: "block", marginBottom: 8, fontSize: 13 }}>Chat da Entrega</strong>
                  <DeliveryChatPanel deliveryId={d.id} getToken={() => customerToken} selfRole="CUSTOMER" />
                </div>
              )}
            </div>
          ))
        ))}
      </main>
    </div>
  );
}
