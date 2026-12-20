import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  buildPkceAuthorizeUrl,
  buildSsoLogoutUrl,
  exchangePkceCodeForTokens,
  resolveAllowedPostLogoutRedirectUri,
  revokeRefreshToken,
  savePkceTransaction,
  verifyIdTokenWithJwks,
} from "@viagem-segura/auth";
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
  const [authenticated, setAuthenticated] = useState(false);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [tracking, setTracking] = useState<DeliveryTrackingResponse | null>(null);
  const [socketStatus, setSocketStatus] = useState<string>("Desconectado");
  const [customerTab, setCustomerTab] = useState<"track" | "request" | "connect">("track");
  const [loading, setLoading] = useState(false);
  const [me, setMe] = useState<{ user: { name?: string | null; email?: string | null; sub: string }; org: { id: string; role: string } } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const returnedState = params.get("state");
    if (!code || !returnedState) return;

    const tokenEndpoint = (import.meta.env.VITE_OIDC_TOKEN_URL ?? "/oidc/token").trim();
    const clientId = (import.meta.env.VITE_OIDC_CLIENT_ID ?? "").trim();
    if (!tokenEndpoint || !clientId) {
      setError("Configuração OIDC incompleta para concluir o login.");
      return;
    }
    setLoading(true);
    exchangePkceCodeForTokens({
      tokenEndpoint,
      clientId,
      redirectUri: `${window.location.origin}/`,
      code,
      returnedState,
    })
      .then(async (tokens) => {
        window.history.replaceState({}, document.title, window.location.pathname);
        const issuer = (import.meta.env.VITE_OIDC_ISSUER_URL ?? "").trim();
        const jwksUri = (
          import.meta.env.VITE_OIDC_JWKS_URI ??
          (issuer ? `${issuer.replace(/\/$/, "")}/protocol/openid-connect/certs` : "")
        ).trim();
        if (!tokens.id_token || !tokens.expectedNonce || !jwksUri || !issuer) {
          throw new Error("Configuração OIDC, nonce ou ID Token ausente para validação.");
        }
        await verifyIdTokenWithJwks({
          idToken: tokens.id_token,
          jwksUri,
          issuer,
          audience: clientId,
          expectedNonce: tokens.expectedNonce,
        });
        await completeLogin(tokens.access_token, tokens.refresh_token, tokens.expires_in, tokens.id_token);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Falha no callback PKCE.");
      })
      .finally(() => setLoading(false));
  }, []);
  const [error, setError] = useState<string | null>(null);
  const refreshTokenRef = useRef<string | null>(null);
  const idTokenRef = useRef<string | null>(null);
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
        const authMode = (import.meta.env.VITE_AUTH_MODE ?? "own").trim().toLowerCase();
        if (authMode !== "oidc") {
          const apiBase = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
          const res = await fetch(`${apiBase}/auth/refresh`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ refreshToken: currentRefresh }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            accessToken?: string;
            refreshToken?: string;
            expiresIn?: number;
          };
          if (!res.ok || typeof data.accessToken !== "string") {
            throw new Error("Falha ao renovar sessão.");
          }
          setCustomerToken(data.accessToken);
          scheduleRefresh(data.refreshToken ?? currentRefresh, data.expiresIn ?? 900);
          return;
        }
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
        scheduleRefresh(data.refresh_token ?? currentRefresh, data.expires_in ?? 300);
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

  async function completeLogin(accessToken: string, refreshToken?: string, expiresIn?: number, idToken?: string) {
    setCustomerToken(accessToken.trim());
    if (idToken) {
      idTokenRef.current = idToken;
    }
    try {
      const meData = await api.getMe();
      setMe(meData);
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
    } catch (err) {
      setCustomerToken(null);
      idTokenRef.current = null;
      setMe(null);
      setDeliveries([]);
      setTracking(null);
      setAuthenticated(false);
      throw err;
    }
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (mode === "credentials") {
        const authMode = (import.meta.env.VITE_AUTH_MODE ?? "own").trim().toLowerCase();
        if (authMode !== "oidc") {
          const apiBase = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
          const res = await fetch(`${apiBase}/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: email.trim(), password }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            accessToken?: string;
            refreshToken?: string;
            expiresIn?: number;
            message?: string;
          };
          if (!res.ok || typeof data.accessToken !== "string") {
            throw new Error(data.message ?? "E-mail ou senha incorretos.");
          }
          await completeLogin(data.accessToken, data.refreshToken, data.expiresIn);
          return;
        }
        const tokenEndpoint = (import.meta.env.VITE_OIDC_TOKEN_URL ?? "/oidc/token").trim();
        const clientId = (import.meta.env.VITE_OIDC_CLIENT_ID ?? "").trim();
        if (!clientId) {
          throw new Error("Client ID de autenticação não configurado.");
        }
        if (!tokenEndpoint) {
          throw new Error("Serviço de autenticação não configurado.");
        }
        if (/^https?:\/\//i.test(tokenEndpoint)) {
          try {
            new URL(tokenEndpoint);
          } catch {
            throw new Error("Configuração de autenticação inválida.");
          }
        }
        const body = new URLSearchParams({
          grant_type: "password",
          client_id: clientId,
          username: email.trim(),
          password,
        });
        const res = await fetch(tokenEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: body.toString(),
        });
        const rawText = await res.text();
        let data: {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
          error?: string;
          error_description?: string;
        } = {};
        try {
          data = rawText ? JSON.parse(rawText) : {};
        } catch {
          throw new Error("Serviço de autenticação indisponível no momento.");
        }
        if (!res.ok || typeof data.access_token !== "string") {
          const desc = data.error_description ?? "";
          if (desc.toLowerCase().includes("invalid user credentials") || data.error === "invalid_grant") {
            throw new Error("E-mail ou senha incorretos.");
          }
          throw new Error(desc || "Não foi possível entrar. Tente novamente.");
        }
        await completeLogin(data.access_token, data.refresh_token, data.expires_in);
      } else {
        await completeLogin(tokenInput);
      }
    } catch (err) {
      clearRefreshTimer();
      refreshTokenRef.current = null;
      setCustomerToken(null);
      setMe(null);
      setAuthenticated(false);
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
        {!import.meta.env.PROD && (
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            <button type="button" onClick={() => setMode("credentials")} style={{ flex: 1, padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", background: mode === "credentials" ? "#0284c7" : "#f8fafc", color: mode === "credentials" ? "#fff" : "#475569", fontWeight: 600 }}>
              E-mail e Senha
            </button>
            <button type="button" onClick={() => setMode("token")} style={{ flex: 1, padding: 8, borderRadius: 6, border: "1px solid #cbd5e1", background: mode === "token" ? "#0284c7" : "#f8fafc", color: mode === "token" ? "#fff" : "#475569", fontWeight: 600 }}>
              Token JWT
            </button>
          </div>
        )}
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
          <button
            type="button"
            onClick={async () => {
              const authMode = (import.meta.env.VITE_AUTH_MODE ?? "own").trim().toLowerCase();
        if (authMode !== "oidc") {
          const apiBase = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
          const res = await fetch(`${apiBase}/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: email.trim(), password }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            accessToken?: string;
            refreshToken?: string;
            expiresIn?: number;
            message?: string;
          };
          if (!res.ok || typeof data.accessToken !== "string") {
            throw new Error(data.message ?? "E-mail ou senha incorretos.");
          }
          await completeLogin(data.accessToken, data.refreshToken, data.expiresIn);
          return;
        }
        const tokenEndpoint = (import.meta.env.VITE_OIDC_TOKEN_URL ?? "/oidc/token").trim();
              const clientId = (import.meta.env.VITE_OIDC_CLIENT_ID ?? "").trim();
              if (!tokenEndpoint || !clientId) {
                setError("Configuração OIDC obrigatória ausente para login SSO.");
                return;
              }
              const tx = await buildPkceAuthorizeUrl({
                authorizeEndpoint: tokenEndpoint.replace(/\/token\/?$/, "/auth"),
                clientId,
                redirectUri: `${window.location.origin}/`,
              });
              savePkceTransaction(tx);
              window.location.assign(tx.url);
            }}
            style={{ padding: 10, borderRadius: 6, background: "#0f172a", color: "#fff", border: "none", fontWeight: 600, cursor: "pointer" }}
          >
            Entrar com SSO (PKCE)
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
          <span style={{ fontSize: 11, color: "#94a3b8" }}>
            {me ? `${me.user.name ?? me.user.email ?? me.user.sub} · ${me.org.role}` : "Área do Cliente"}
          </span>
        </div>
        <button
          type="button"
          onClick={async () => {
            const rt = refreshTokenRef.current;
            const idToken = idTokenRef.current;
            clearRefreshTimer();
            refreshTokenRef.current = null;
            idTokenRef.current = null;
            setCustomerToken(null);
            if (typeof window !== "undefined") {
              sessionStorage.removeItem("vg_token");
              localStorage.removeItem("vg_token");
              sessionStorage.removeItem("customer_token");
              localStorage.removeItem("customer_token");
            }
            setMe(null);
            setAuthenticated(false);

            let remoteFailed = false;
            const rawTokenUrl = (import.meta.env.VITE_OIDC_TOKEN_URL ?? "/oidc/token").trim();
            const clientId = (import.meta.env.VITE_OIDC_CLIENT_ID ?? "").trim();
            if (rt && rawTokenUrl && clientId) {
              const revoked = await revokeRefreshToken({
                revocationEndpoint: rawTokenUrl.replace(/\/token\/?$/, "/revoke"),
                clientId,
                refreshToken: rt,
              });
              if (!revoked) remoteFailed = true;
            }

            const endSessionEndpoint = (import.meta.env.VITE_OIDC_END_SESSION_URL ?? "").trim();
            if (endSessionEndpoint && typeof window !== "undefined") {
              try {
                const postLogoutRedirectUri = resolveAllowedPostLogoutRedirectUri(
                  import.meta.env.VITE_OIDC_POST_LOGOUT_REDIRECT_URI,
                  window.location.origin,
                );
                const ssoUrl = buildSsoLogoutUrl({
                  endSessionEndpoint,
                  postLogoutRedirectUri,
                  idTokenHint: idToken ?? undefined,
                });
                window.location.assign(ssoUrl);
              } catch {
                remoteFailed = true;
              }
            }

            setError(
              remoteFailed
                ? "Sessão local encerrada. Não foi possível confirmar o encerramento remoto."
                : "Sessão encerrada com sucesso.",
            );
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
