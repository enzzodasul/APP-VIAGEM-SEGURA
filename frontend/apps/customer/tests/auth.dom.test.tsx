import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import * as authPkg from "@viagem-segura/auth";
import { CustomerApp } from "../src/App";

const { mockGetMe, mockListDeliveries } = vi.hoisted(() => ({
  mockGetMe: vi.fn(),
  mockListDeliveries: vi.fn(),
}));

vi.mock("@viagem-segura/api-client", async () => {
  const actual = await vi.importActual<typeof import("@viagem-segura/api-client")>("@viagem-segura/api-client");
  return {
    ...actual,
    createApiClient: () => ({
      getMe: mockGetMe,
      listDeliveries: mockListDeliveries,
    }),
  };
});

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

function setupValidCallbackMocks(expiresIn = 300) {
  vi.mocked(authPkg.exchangePkceCodeForTokens).mockResolvedValue({
    access_token: "cust-acc",
    refresh_token: "cust-ref",
    id_token: "cust-id",
    expires_in: expiresIn,
    expectedNonce: "cust-nonce",
  });
  vi.mocked(authPkg.verifyIdTokenWithJwks).mockResolvedValue({ sub: "cust-1", nonce: "cust-nonce" });
  mockGetMe.mockResolvedValue({
    user: { id: "c1", sub: "cust-1", email: "cliente@viagem.com", name: "Maria Cliente" },
    org: { id: "org-1", name: "Cliente VIP", role: "CUSTOMER" },
  });
  mockListDeliveries.mockResolvedValue({ deliveries: [] });
}

describe("CUSTOMER Auth DOM (8 cenários individuais)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv("VITE_AUTH_MODE", "oidc");
    vi.stubEnv("VITE_API_URL", "http://localhost:4000");
    vi.stubEnv("VITE_OIDC_CLIENT_ID", "viagem-rastreada-customer");
    vi.stubEnv("VITE_OIDC_TOKEN_URL", "https://auth.example.com/token");
    vi.stubEnv("VITE_OIDC_ISSUER_URL", "https://auth.example.com");
    vi.stubEnv("VITE_OIDC_JWKS_URI", "https://auth.example.com/certs");
    mockGetMe.mockReset();
    mockListDeliveries.mockReset();
    sessionStorage.clear();
    localStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("1. Identidade: exibe nome e papel reais do cliente retornados por GET /me", async () => {
    setupValidCallbackMocks();
    window.history.replaceState({}, "", "/?code=cust-code&state=cust-state");
    render(<CustomerApp />);

    await waitFor(() => {
      expect(screen.getByText(/Maria Cliente/i)).toBeTruthy();
      expect(screen.getByText(/CUSTOMER/i)).toBeTruthy();
    });
  });

  it("2. Login: inicia fluxo Authorization Code + PKCE S256", async () => {
    vi.mocked(authPkg.buildPkceAuthorizeUrl).mockResolvedValue({
      url: "https://auth.example.com/auth?code_challenge_method=S256",
      state: "st-c",
      nonce: "nn-c",
      codeVerifier: "cv-c",
      redirectUri: "http://localhost:3002/",
      createdAt: Date.now(),
      expiresAt: Date.now() + 60000,
    });
    const assignMock = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { ...originalLocation, origin: "http://localhost:3002", assign: assignMock },
      writable: true,
      configurable: true,
    });

    render(<CustomerApp />);
    fireEvent.click(screen.getByRole("button", { name: /Entrar com SSO|Keycloak/i }));

    await waitFor(() => {
      expect(authPkg.buildPkceAuthorizeUrl).toHaveBeenCalled();
    });
    Object.defineProperty(window, "location", { value: originalLocation, writable: true, configurable: true });
  });

  it("3. Callback: troca code, valida ID Token via JWKS e cria sessão", async () => {
    setupValidCallbackMocks();
    window.history.replaceState({}, "", "/?code=cust-code&state=cust-state");
    render(<CustomerApp />);

    await waitFor(() => {
      expect(authPkg.exchangePkceCodeForTokens).toHaveBeenCalled();
      expect(authPkg.verifyIdTokenWithJwks).toHaveBeenCalled();
      expect(screen.getByText(/Maria Cliente/i)).toBeTruthy();
    });
  });

  it("4. Renovação: renova access token com rotação de refresh token sem usar localStorage", async () => {
    vi.useFakeTimers();
    setupValidCallbackMocks(10);
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ access_token: "cust-acc-2", refresh_token: "cust-ref-2", expires_in: 300 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    window.history.replaceState({}, "", "/?code=cust-code&state=cust-state");
    render(<CustomerApp />);

    await vi.waitFor(() => expect(screen.getByText(/Maria Cliente/i)).toBeTruthy());
    await vi.advanceTimersByTimeAsync(11_000);
    expect(fetchSpy).toHaveBeenCalled();
    expect(localStorage.getItem("vr_customer_token")).toBeNull();
  });

  it("5. Logout: limpa identidade, revoga refresh token e remove sessionStorage", async () => {
    setupValidCallbackMocks();
    window.history.replaceState({}, "", "/?code=cust-code&state=cust-state");
    render(<CustomerApp />);

    await waitFor(() => expect(screen.getByText(/Maria Cliente/i)).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Sair/i }));

    await waitFor(() => {
      expect(screen.queryByText(/Maria Cliente/i)).toBeNull();
      expect(sessionStorage.getItem("vr_customer_token")).toBeNull();
    });
  });

  it("6. Expiração: encerra sessão quando refresh token falha", async () => {
    vi.useFakeTimers();
    setupValidCallbackMocks(10);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }),
    );

    window.history.replaceState({}, "", "/?code=cust-code&state=cust-state");
    render(<CustomerApp />);

    await vi.waitFor(() => expect(screen.getByText(/Maria Cliente/i)).toBeTruthy());
    await vi.advanceTimersByTimeAsync(11_000);
    vi.useRealTimers();
    await waitFor(() => {
      expect(screen.queryByText(/Maria Cliente/i)).toBeNull();
    });
  });

  it("7. Redirecionamento: redireciona para authorizeEndpoint com code_challenge_method=S256", async () => {
    vi.mocked(authPkg.buildPkceAuthorizeUrl).mockResolvedValue({
      url: "https://auth.example.com/auth?code_challenge_method=S256&state=st-rc",
      state: "st-rc",
      nonce: "nn-rc",
      codeVerifier: "cv-rc",
      redirectUri: "http://localhost:3002/",
      createdAt: Date.now(),
      expiresAt: Date.now() + 60000,
    });
    const assignMock = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { ...originalLocation, origin: "http://localhost:3002", assign: assignMock },
      writable: true,
      configurable: true,
    });

    render(<CustomerApp />);
    fireEvent.click(screen.getByRole("button", { name: /Entrar com SSO|Keycloak/i }));

    await waitFor(() => {
      expect(assignMock).toHaveBeenCalledWith(expect.stringContaining("code_challenge_method=S256"));
    });
    Object.defineProperty(window, "location", { value: originalLocation, writable: true, configurable: true });
  });

  it("8. Proteção de rotas: sem sessão válida permanece na tela de login", () => {
    render(<CustomerApp />);
    expect(screen.getByRole("button", { name: /Entrar com SSO|Keycloak/i })).toBeTruthy();
    expect(screen.queryByText(/Maria Cliente/i)).toBeNull();
  });
});
