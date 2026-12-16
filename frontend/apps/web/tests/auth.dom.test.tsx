import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import * as authPkg from "@viagem-segura/auth";
import { AuthProvider, useAuth } from "../src/contexts/AuthContext";
import { Header } from "../src/layouts/Header";
import { ProtectedRoute } from "../src/App";
import { LoginPage } from "../src/pages/LoginPage";
import { apiClient } from "../src/services/api";
import { MembershipRole } from "@viagem-segura/types";

vi.mock("@viagem-segura/auth", async () => {
  const actual = await vi.importActual<typeof import("@viagem-segura/auth")>("@viagem-segura/auth");
  return {
    ...actual,
    buildPkceAuthorizeUrl: vi.fn(),
    exchangePkceCodeForTokens: vi.fn(),
    verifyIdTokenWithJwks: vi.fn(),
    revokeRefreshToken: vi.fn().mockResolvedValue(true),
  };
});

function AuthHarness() {
  const { session, error, loginWithOidcTokens, logout } = useAuth();
  return (
    <div>
      {session ? (
        <Header />
      ) : (
        <span data-testid="logged-out">Desconectado</span>
      )}
      {error && <span role="alert">{error}</span>}
      <button onClick={() => loginWithOidcTokens("access-1", "refresh-1", 10, "id-1")}>
        Simular Sessão
      </button>
      <button onClick={() => logout()}>Sair</button>
    </div>
  );
}

describe("WEB Auth DOM (8 cenários)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv("VITE_OIDC_CLIENT_ID", "viagem-rastreada-web");
    vi.stubEnv("VITE_OIDC_TOKEN_URL", "https://auth.example.com/token");
    vi.stubEnv("VITE_OIDC_JWKS_URI", "https://auth.example.com/jwks");
    vi.stubEnv("VITE_OIDC_ISSUER_URL", "https://auth.example.com/realms/prod");
    sessionStorage.clear();
    localStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("1. Identidade: exibe nome do usuário, e-mail, organização e papel no Header", async () => {
    vi.spyOn(apiClient, "getMe").mockResolvedValue({
      user: { id: "u1", sub: "sub-1", email: "admin@viagem.com", name: "Gestor Silva" },
      org: { id: "org-1", name: "Transportadora Alfa", role: MembershipRole.ADMIN },
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <AuthHarness />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("Simular Sessão"));
    await waitFor(() => {
      expect(screen.getByText(/Transportadora Alfa/i)).toBeTruthy();
      expect(screen.getByText(/Gestor Silva/i)).toBeTruthy();
    });
  });

  it("2. Login: inicia fluxo Authorization Code + PKCE S256", async () => {
    vi.mocked(authPkg.buildPkceAuthorizeUrl).mockResolvedValue({
      url: "https://auth.example.com/auth?code_challenge_method=S256",
      state: "st-1",
      nonce: "nn-1",
      codeVerifier: "cv-1",
      redirectUri: "http://localhost:3000/login",
      createdAt: Date.now(),
      expiresAt: Date.now() + 60000,
    });
    const assignMock = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { ...originalLocation, origin: "http://localhost:3000", assign: assignMock },
      writable: true,
      configurable: true,
    });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    const ssoBtn = screen.getByRole("button", { name: /Entrar com SSO \(PKCE\)/i });
    fireEvent.click(ssoBtn);
    await waitFor(() => {
      expect(authPkg.buildPkceAuthorizeUrl).toHaveBeenCalled();
      expect(assignMock).toHaveBeenCalledWith(expect.stringContaining("code_challenge_method=S256"));
    });
    Object.defineProperty(window, "location", { value: originalLocation, writable: true, configurable: true });
  });

  it("3. Callback: troca code, valida ID Token via JWKS e cria sessão", async () => {
    vi.mocked(authPkg.exchangePkceCodeForTokens).mockResolvedValue({
      access_token: "acc-cb",
      refresh_token: "ref-cb",
      id_token: "id-cb",
      expires_in: 300,
      expectedNonce: "nn-cb",
    });
    vi.mocked(authPkg.verifyIdTokenWithJwks).mockResolvedValue({ sub: "sub-cb", nonce: "nn-cb" });
    vi.spyOn(apiClient, "getMe").mockResolvedValue({
      user: { id: "u1", sub: "sub-cb", email: "op@viagem.com", name: "Operador" },
      org: { id: "org-1", name: "Org Teste", role: MembershipRole.DISPATCHER },
    });

    window.history.replaceState({}, "", "/login?code=abc&state=st-cb");

    render(
      <MemoryRouter initialEntries={["/login?code=abc&state=st-cb"]}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={<div>Painel Interno</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(authPkg.verifyIdTokenWithJwks).toHaveBeenCalled();
      expect(screen.getByText("Painel Interno")).toBeTruthy();
    });
  });

  it("4. Renovação: renova access token com refresh token sem armazenar em localStorage", async () => {
    vi.useFakeTimers();
    vi.spyOn(apiClient, "getMe").mockResolvedValue({
      user: { id: "u1", sub: "sub-1", email: "admin@viagem.com", name: "Gestor" },
      org: { id: "org-1", name: "Org", role: MembershipRole.ADMIN },
    });
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ access_token: "acc-new", refresh_token: "ref-new", expires_in: 300 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(
      <MemoryRouter>
        <AuthProvider>
          <AuthHarness />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("Simular Sessão"));
    await vi.waitFor(() => expect(screen.getByText(/Gestor/i)).toBeTruthy());

    await vi.advanceTimersByTimeAsync(11_000);
    expect(fetchSpy).toHaveBeenCalled();
    expect(localStorage.getItem("vg_token")).toBeNull();
    vi.useRealTimers();
  });

  it("5. Logout: limpa identidade, revoga refresh token e remove sessão", async () => {
    vi.spyOn(apiClient, "getMe").mockResolvedValue({
      user: { id: "u1", sub: "sub-1", email: "admin@viagem.com", name: "Gestor" },
      org: { id: "org-1", name: "Org", role: MembershipRole.ADMIN },
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <AuthHarness />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("Simular Sessão"));
    await waitFor(() => expect(screen.getByText(/Gestor/i)).toBeTruthy());

    fireEvent.click(screen.getAllByText("Sair")[0]);
    await waitFor(() => {
      expect(screen.getByTestId("logged-out")).toBeTruthy();
      expect(sessionStorage.getItem("vg_token")).toBeNull();
    });
  });

  it("6. Expiração: encerra sessão quando refresh token falha", async () => {
    vi.useFakeTimers();
    vi.spyOn(apiClient, "getMe").mockResolvedValue({
      user: { id: "u1", sub: "sub-1", email: "admin@viagem.com", name: "Gestor" },
      org: { id: "org-1", name: "Org", role: MembershipRole.ADMIN },
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }),
    );

    render(
      <MemoryRouter>
        <AuthProvider>
          <AuthHarness />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("Simular Sessão"));
    await vi.waitFor(() => expect(screen.getByText(/Gestor/i)).toBeTruthy());

    await vi.advanceTimersByTimeAsync(11_000);
    await vi.waitFor(() => {
      expect(screen.getByTestId("logged-out")).toBeTruthy();
    });
    vi.useRealTimers();
  });

  it("7. Redirecionamento: redireciona usuário autenticado de /login para /dashboard", async () => {
    vi.spyOn(apiClient, "getMe").mockResolvedValue({
      user: { id: "u1", sub: "sub-1", email: "admin@viagem.com", name: "Gestor" },
      org: { id: "org-1", name: "Org", role: MembershipRole.ADMIN },
    });

    function Wrapper() {
      const { loginWithOidcTokens } = useAuth();
      return (
        <>
          <button onClick={() => loginWithOidcTokens("acc-1")}>Logar</button>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={<div>Dashboard Destino</div>} />
          </Routes>
        </>
      );
    }

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <AuthProvider>
          <Wrapper />
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("Logar"));
    await waitFor(() => {
      expect(screen.getByText("Dashboard Destino")).toBeTruthy();
    });
  });

  it("8. Proteção de rotas: redireciona usuário não autenticado para /login", () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div>Tela de Login</div>} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute allowedRoles={[MembershipRole.ADMIN]}>
                  <div>Área Protegida</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText("Tela de Login")).toBeTruthy();
    expect(screen.queryByText("Área Protegida")).toBeNull();
  });
});
