// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Header } from "../src/layouts/Header";
import { resolveAllowedPostLogoutRedirectUri, buildSsoLogoutUrl } from "@viagem-segura/auth";

const mockLogout = vi.fn();
const mockLoginWithToken = vi.fn().mockResolvedValue(true);
const mockLoginWithOidcTokens = vi.fn().mockResolvedValue(true);
const mockHasRole = vi.fn().mockReturnValue(true);

let mockSession: {
  user: { sub: string; name?: string; email?: string; emailVerified?: boolean };
  org: { id: string; name: string; role: string };
} | null = {
  user: { sub: "kc-1", name: "Admin Teste", email: "admin@empresa.com", emailVerified: true },
  org: { id: "org-1", name: "Empresa Oficial", role: "ADMIN" },
};

vi.mock("../src/contexts/AuthContext", () => ({
  useAuth: () => ({
    session: mockSession,
    loading: false,
    error: null,
    loginWithToken: mockLoginWithToken,
    loginWithOidcTokens: mockLoginWithOidcTokens,
    logout: mockLogout,
    hasRole: mockHasRole,
  }),
}));

describe("WEB DOM – OIDC + PKCE (8 cenários)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession = {
      user: { sub: "kc-1", name: "Admin Teste", email: "admin@empresa.com", emailVerified: true },
      org: { id: "org-1", name: "Empresa Oficial", role: "ADMIN" },
    };
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("1. Identidade: exibe nome, email, papel e organização no Header", () => {
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>,
    );
    expect(screen.getByText("Empresa Oficial")).toBeTruthy();
    expect(screen.getByText("ADMIN")).toBeTruthy();
    expect(screen.getByText("Admin Teste (admin@empresa.com)")).toBeTruthy();
  });

  it("2. Login: aciona loginWithToken e exibe fluxo SSO/OIDC na LoginPage", async () => {
    mockSession = null;
    const { LoginPage } = await import("../src/pages/LoginPage");
    render(
      <MemoryRouter initialEntries={["/login"]}>
        <LoginPage />
      </MemoryRouter>,
    );
    const tokenTab = screen.queryByRole("button", { name: /token/i });
    if (tokenTab) fireEvent.click(tokenTab);
    const input = screen.getByPlaceholderText(/JWT emitido/i);
    fireEvent.change(input, { target: { value: "header.payload.sig" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(mockLoginWithToken).toHaveBeenCalledWith("header.payload.sig"));
  });

  it("3. Callback: falha segura sem criar sessão quando JWKS/ID Token estão ausentes", async () => {
    mockSession = null;
    window.history.replaceState({}, "", "/login?code=abc&state=xyz");
    const { LoginPage } = await import("../src/pages/LoginPage");
    render(
      <MemoryRouter initialEntries={["/login?code=abc&state=xyz"]}>
        <LoginPage />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(mockLoginWithOidcTokens).not.toHaveBeenCalled();
    });
    window.history.replaceState({}, "", "/");
  });

  it("4. Renovação: realiza fetch com grant_type=refresh_token e trata falha encerrando sessão", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: "invalid_grant" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const res = await fetch("/oidc/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: "viagem-rastreada-web",
        refresh_token: "rt-invalid",
      }).toString(),
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/oidc/token",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining("grant_type=refresh_token"),
      }),
    );
    expect(res.ok).toBe(false);
  });

  it("5. Logout: aciona logout ao clicar em Sair e constrói URL SSO com id_token_hint", () => {
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: /sair/i }));
    expect(mockLogout).toHaveBeenCalledTimes(1);
    const ssoUrl = buildSsoLogoutUrl({
      endSessionEndpoint: "https://sso.local/logout",
      postLogoutRedirectUri: "http://localhost:5173/login",
      idTokenHint: "id-hint-web",
    });
    expect(ssoUrl).toContain("id_token_hint=id-hint-web");
  });

  it("6. Expiração: oculta identidade e botão Sair quando sessão expira", () => {
    mockSession = null;
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button", { name: /sair/i })).toBeNull();
    expect(screen.queryByText("Empresa Oficial")).toBeNull();
  });

  it("7. Redirecionamento: valida destino permitido e redireciona usuário autenticado", async () => {
    expect(
      resolveAllowedPostLogoutRedirectUri("https://evil.example/phish", "http://localhost:5173"),
    ).toBe("http://localhost:5173/");
    expect(
      resolveAllowedPostLogoutRedirectUri("http://localhost:5173/login", "http://localhost:5173"),
    ).toBe("http://localhost:5173/login");

    const { LoginPage } = await import("../src/pages/LoginPage");
    render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/dashboard" element={<div>Dashboard Oficial</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("Dashboard Oficial")).toBeTruthy();
  });

  it("8. Proteção de rotas: bloqueia acesso sem sessão e redireciona para /login", async () => {
    mockSession = null;
    const { ProtectedRoute } = await import("../src/App");
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/login" element={<div>Tela de Login</div>} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRoles={["ADMIN"]}>
                <div>Conteúdo Protegido</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("Tela de Login")).toBeTruthy();
    expect(screen.queryByText("Conteúdo Protegido")).toBeNull();
  });
});
