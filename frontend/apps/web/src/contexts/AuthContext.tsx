import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { AuthMeResponse } from "@viagem-segura/api-client";
import type { MembershipRole } from "@viagem-segura/types";
import { apiClient, setApiToken, setUnauthorizedHandler } from "../services/api";

interface AuthState {
  session: AuthMeResponse | null;
  loading: boolean;
  error: string | null;
  loginWithToken: (token: string) => Promise<boolean>;
  logout: () => void;
  hasRole: (allowed: MembershipRole[] | "PUBLIC") => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthMeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const logout = useCallback(() => {
    setApiToken(null);
    setSession(null);
    setError(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setSession(null);
      setError("Sessão expirada ou não autorizada. Faça login novamente.");
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const loginWithToken = useCallback(async (token: string): Promise<boolean> => {
    const trimmed = token.trim();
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
      return true;
    } catch (err) {
      setApiToken(null);
      setSession(null);
      setError(err instanceof Error ? err.message : "Falha ao validar sessão na API.");
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  const hasRole = useCallback(
    (allowed: MembershipRole[] | "PUBLIC") => {
      if (allowed === "PUBLIC") return true;
      if (!session) return false;
      return allowed.includes(session.org.role);
    },
    [session],
  );

  return (
    <AuthContext.Provider value={{ session, loading, error, loginWithToken, logout, hasRole }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve ser utilizado dentro de AuthProvider");
  return ctx;
}
