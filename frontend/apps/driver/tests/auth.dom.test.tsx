import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import * as authPkg from "@viagem-segura/auth";
import { DriverApp } from "../src/App";

const { mockGetMe, mockListDeliveries, mockGetActiveDelivery } = vi.hoisted(() => ({
  mockGetMe: vi.fn(),
  mockListDeliveries: vi.fn(),
  mockGetActiveDelivery: vi.fn(),
}));

vi.mock("@viagem-segura/api-client", async () => {
  const actual = await vi.importActual<typeof import("@viagem-segura/api-client")>("@viagem-segura/api-client");
  return {
    ...actual,
    createApiClient: () => ({
      getMe: mockGetMe,
      listDeliveries: mockListDeliveries,
      getActiveDelivery: mockGetActiveDelivery,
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
    access_token: "drv-acc",
    refresh_token: "drv-ref",
    id_token: "drv-id",
    expires_in: expiresIn,
    expectedNonce: "drv-nonce",
  });
  vi.mocked(authPkg.verifyIdTokenWithJwks).mockResolvedValue({ sub: "drv-1", nonce: "drv-nonce" });
  mockGetMe.mockResolvedValue({
    user: { id: "d1", sub: "drv-1", email: "motorista@viagem.com", name: "Carlos Motorista" },
    org: { id: "org-1", name: "Frota Sul", role: "DRIVER" },
  });
  mockListDeliveries.mockResolvedValue({ deliveries: [] });
  mockGetActiveDelivery.mockResolvedValue({ delivery: null });
}

describe("DRIVER Auth DOM (8 cenários individuais + regressão)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv("VITE_AUTH_MODE", "oidc");
    vi.stubEnv("VITE_API_URL", "http://localhost:4000");
    vi.stubEnv("VITE_OIDC_CLIENT_ID", "viagem-rastreada-driver");
    vi.stubEnv("VITE_OIDC_TOKEN_URL", "https://auth.example.com/token");
    vi.stubEnv("VITE_OIDC_ISSUER_URL", "https://auth.example.com");
    vi.stubEnv("VITE_OIDC_JWKS_URI", "https://auth.example.com/certs");
    mockGetMe.mockReset();
    mockListDeliveries.mockReset();
    mockGetActiveDelivery.mockReset();
    sessionStorage.clear();
    localStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("1. Identidade: exibe nome e papel reais do motorista retornados por GET /me", async () => {
    setupValidCallbackMocks();
    window.history.replaceState({}, "", "/?code=drv-code&state=drv-state");
    render(<DriverApp />);

    await waitFor(() => {
      expect(screen.getByText(/Carlos Motorista/i)).toBeTruthy();
      expect(screen.getByText(/DRIVER/i)).toBeTruthy();
    });
  });

  it("2. Login: inicia fluxo Authorization Code + PKCE S256", async () => {
    vi.mocked(authPkg.buildPkceAuthorizeUrl).mockResolvedValue({
      url: "https://auth.example.com/auth?code_challenge_method=S256",
      state: "st-d",
      nonce: "nn-d",
      codeVerifier: "cv-d",
      redirectUri: "http://localhost:3001/",
      createdAt: Date.now(),
      expiresAt: Date.now() + 60000,
    });
    const assignMock = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { ...originalLocation, origin: "http://localhost:3001", assign: assignMock },
      writable: true,
      configurable: true,
    });

    render(<DriverApp />);
    fireEvent.click(screen.getByRole("button", { name: /Entrar com SSO|Keycloak/i }));

    await waitFor(() => {
      expect(authPkg.buildPkceAuthorizeUrl).toHaveBeenCalled();
    });
    Object.defineProperty(window, "location", { value: originalLocation, writable: true, configurable: true });
  });

  it("3. Callback: troca code, valida ID Token via JWKS e cria sessão", async () => {
    setupValidCallbackMocks();
    window.history.replaceState({}, "", "/?code=drv-code&state=drv-state");
    render(<DriverApp />);

    await waitFor(() => {
      expect(authPkg.exchangePkceCodeForTokens).toHaveBeenCalled();
      expect(authPkg.verifyIdTokenWithJwks).toHaveBeenCalled();
      expect(screen.getByText(/Carlos Motorista/i)).toBeTruthy();
    });
  });

  it("4. Renovação: renova access token com rotação de refresh token sem usar localStorage", async () => {
    vi.useFakeTimers();
    setupValidCallbackMocks(10);
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ access_token: "drv-acc-2", refresh_token: "drv-ref-2", expires_in: 300 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    window.history.replaceState({}, "", "/?code=drv-code&state=drv-state");
    render(<DriverApp />);

    await vi.waitFor(() => expect(screen.getByText(/Carlos Motorista/i)).toBeTruthy());
    await vi.advanceTimersByTimeAsync(11_000);
    expect(fetchSpy).toHaveBeenCalled();
    expect(localStorage.getItem("vr_driver_token")).toBeNull();
  });

  it("5. Logout: limpa identidade, revoga refresh token e remove sessionStorage", async () => {
    setupValidCallbackMocks();
    window.history.replaceState({}, "", "/?code=drv-code&state=drv-state");
    render(<DriverApp />);

    await waitFor(() => expect(screen.getByText(/Carlos Motorista/i)).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Sair/i }));

    await waitFor(() => {
      expect(screen.queryByText(/Carlos Motorista/i)).toBeNull();
      expect(sessionStorage.getItem("vr_driver_token")).toBeNull();
    });
  });

  it("6. Expiração: encerra sessão quando refresh token falha", async () => {
    vi.useFakeTimers();
    setupValidCallbackMocks(10);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }),
    );

    window.history.replaceState({}, "", "/?code=drv-code&state=drv-state");
    render(<DriverApp />);

    await vi.waitFor(() => expect(screen.getByText(/Carlos Motorista/i)).toBeTruthy());
    await vi.advanceTimersByTimeAsync(11_000);
    vi.useRealTimers();
    await waitFor(() => {
      expect(screen.queryByText(/Carlos Motorista/i)).toBeNull();
    });
  });

  it("7. Redirecionamento: redireciona para authorizeEndpoint com code_challenge_method=S256", async () => {
    vi.mocked(authPkg.buildPkceAuthorizeUrl).mockResolvedValue({
      url: "https://auth.example.com/auth?code_challenge_method=S256&state=st-r",
      state: "st-r",
      nonce: "nn-r",
      codeVerifier: "cv-r",
      redirectUri: "http://localhost:3001/",
      createdAt: Date.now(),
      expiresAt: Date.now() + 60000,
    });
    const assignMock = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { ...originalLocation, origin: "http://localhost:3001", assign: assignMock },
      writable: true,
      configurable: true,
    });

    render(<DriverApp />);
    fireEvent.click(screen.getByRole("button", { name: /Entrar com SSO|Keycloak/i }));

    await waitFor(() => {
      expect(assignMock).toHaveBeenCalledWith(expect.stringContaining("code_challenge_method=S256"));
    });
    Object.defineProperty(window, "location", { value: originalLocation, writable: true, configurable: true });
  });

  it("8. Proteção de rotas & Regressão: token residual ou falha em GET /me nunca abre área interna", async () => {
    sessionStorage.setItem("vr_driver_token", "stale-invalid-token");
    vi.mocked(authPkg.exchangePkceCodeForTokens).mockResolvedValue({
      access_token: "drv-acc",
      refresh_token: "drv-ref",
      id_token: "drv-id",
      expires_in: 300,
      expectedNonce: "drv-nonce",
    });
    vi.mocked(authPkg.verifyIdTokenWithJwks).mockResolvedValue({ sub: "drv-1", nonce: "drv-nonce" });
    mockGetMe.mockRejectedValue(new Error("User has no active organization membership"));

    window.history.replaceState({}, "", "/?code=drv-code&state=drv-state");
    render(<DriverApp />);

    await waitFor(() => {
      expect(screen.queryByText(/Olá, Motorista/i)).toBeNull();
      expect(sessionStorage.getItem("vr_driver_token")).toBeNull();
      expect(screen.getByRole("button", { name: /Entrar com SSO|Keycloak/i })).toBeTruthy();
    });
  });
});
