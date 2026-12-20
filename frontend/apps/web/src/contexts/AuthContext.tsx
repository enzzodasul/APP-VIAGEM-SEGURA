import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { AuthMeResponse } from "@viagem-segura/api-client";
import type { MembershipRole } from "@viagem-segura/types";
import { buildSsoLogoutUrl, resolveAllowedPostLogoutRedirectUri, revokeRefreshToken } from "@viagem-segura/auth";
import { apiClient, setApiToken, setUnauthorizedHandler } from "../services/api";

interface AuthState {
  session: AuthMeResponse | null;
  loading: boolean;
  error: string | null;
  loginWithToken: (token: string) => Promise<boolean>;
  loginWithOidcTokens: (accessToken: string, refreshToken?: string, expiresIn?: number, idToken?: string) => Promise<boolean>;
  logout: () => void;
  hasRole: (allowed: MembershipRole[] | "PUBLIC") => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthMeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refreshTokenRef = useRef<string | null>(null);
  const idTokenRef = useRef<string | null>(null);
  const refreshTimerRef = useRef<number | null>(null);

  const clearRefreshTimer = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  }, []);

  const logout = useCallback(async () => {
    const rt = refreshTokenRef.current;
    const idToken = idTokenRef.current;
    clearRefreshTimer();
    refreshTokenRef.current = null;
    idTokenRef.current = null;
    setApiToken(null);
    setSession(null);
    if (typeof window !== "undefined") {
      sessionStorage.removeItem("vg_token");
      localStorage.removeItem("vg_token");
    }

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
        : null,
    );
  }, [clearRefreshTimer]);

  const scheduleRefresh = useCallback(
    (refreshToken: string, expiresInSeconds: number) => {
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
            setApiToken(data.accessToken);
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
          setApiToken(data.access_token);
          scheduleRefresh(data.refresh_token ?? currentRefresh, data.expires_in ?? 300);
        } catch {
          logout();
          setError("Sessão expirada. Faça login novamente.");
        }
      }, delayMs);
    },
    [clearRefreshTimer, logout],
  );

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearRefreshTimer();
      refreshTokenRef.current = null;
      setSession(null);
      setError("Sessão expirada ou não autorizada. Faça login novamente.");
    });
    return () => {
      clearRefreshTimer();
      setUnauthorizedHandler(null);
    };
  }, [clearRefreshTimer]);

  const loginWithOidcTokens = useCallback(
    async (accessToken: string, refreshToken?: string, expiresIn?: number, idToken?: string): Promise<boolean> => {
      const trimmed = accessToken.trim();
      if (!trimmed) {
        setError("Informe um token OIDC Bearer válido.");
        return false;
      }
      setLoading(true);
      setError(null);
      setApiToken(trimmed);
      try {
        const me = await apiClient.getMe();
        setSession(me);
        if (idToken) {
          idTokenRef.current = idToken;
        }
        if (refreshToken) {
          scheduleRefresh(refreshToken, expiresIn ?? 300);
        }
        return true;
      } catch (err) {
        clearRefreshTimer();
        refreshTokenRef.current = null;
        idTokenRef.current = null;
        setApiToken(null);
        setSession(null);
        setError(err instanceof Error ? err.message : "Falha ao validar sessão na API.");
        return false;
      } finally {
        setLoading(false);
      }
    },
    [clearRefreshTimer, scheduleRefresh],
  );

  const loginWithToken = useCallback(
    async (token: string): Promise<boolean> => loginWithOidcTokens(token),
    [loginWithOidcTokens],
  );

  const hasRole = useCallback(
    (allowed: MembershipRole[] | "PUBLIC") => {
      if (allowed === "PUBLIC") return true;
      if (!session) return false;
      return allowed.includes(session.org.role);
    },
    [session],
  );

  return (
    <AuthContext.Provider value={{ session, loading, error, loginWithToken, loginWithOidcTokens, logout, hasRole }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve ser utilizado dentro de AuthProvider");
  return ctx;
}
