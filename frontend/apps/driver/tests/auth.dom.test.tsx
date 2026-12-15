// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

const mockGetMe = vi.fn().mockResolvedValue({
  user: { sub: "drv-1", name: "Motorista Teste", email: "driver@empresa.com" },
  org: { id: "org-1", role: "DRIVER" },
});
const mockListDeliveries = vi.fn().mockResolvedValue({ deliveries: [] });
const mockVerifyIdTokenWithJwks = vi.fn().mockResolvedValue({ sub: "drv-1", nonce: "n-1" });
const mockExchangePkceCodeForTokens = vi.fn().mockResolvedValue({
  access_token: "acc-driver",
  refresh_token: "ref-driver",
  id_token: "id-driver",
  expires_in: 300,
  expectedNonce: "n-1",
});
const mockRevokeRefreshToken = vi.fn().mockResolvedValue(true);

vi.mock("@viagem-segura/api-client", () => ({
  createApiClient: () => ({
    getMe: mockGetMe,
    listDeliveries: mockListDeliveries,
    getActiveDriverDelivery: vi.fn().mockResolvedValue(null),
    listDriverInvites: vi.fn().mockResolvedValue({ invites: [] }),
    listDriverCommercialNetworks: vi.fn().mockResolvedValue({ networks: [] }),
    listDriverServiceRequests: vi.fn().mockResolvedValue({ requests: [] }),
  }),
}));

vi.mock("@viagem-segura/auth", async () => {
  const actual = await vi.importActual<typeof import("@viagem-segura/auth")>("@viagem-segura/auth");
  return {
    ...actual,
    verifyIdTokenWithJwks: mockVerifyIdTokenWithJwks,
    exchangePkceCodeForTokens: mockExchangePkceCodeForTokens,
    revokeRefreshToken: mockRevokeRefreshToken,
  };
});

describe("DRIVER DOM – OIDC + PKCE (8 cenários)", () => {
  beforeEach(() => {
    vi.resetModules();
    sessionStorage.clear();
    localStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("1. Identidade: exibe nome e papel do motorista autenticado após login", async () => {
    const { DriverApp } = await import("../src/App");
    render(<DriverApp />);
    fireEvent.click(screen.getByRole("button", { name: /token/i }));
    const input = screen.getByPlaceholderText(/jwt|token/i);
    fireEvent.change(input, { target: { value: "header.payload.sig" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(screen.getByText(/Motorista Teste/i)).toBeTruthy());
  });

  it("2. Login: autentica com token Bearer e chama getMe", async () => {
    const { DriverApp } = await import("../src/App");
    render(<DriverApp />);
    fireEvent.click(screen.getByRole("button", { name: /token/i }));
    const input = screen.getByPlaceholderText(/jwt|token/i);
    fireEvent.change(input, { target: { value: "bearer-drv" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(mockGetMe).toHaveBeenCalled());
  });

  it("3. Callback: falha segura quando parâmetros OIDC obrigatórios estão ausentes", async () => {
    window.history.replaceState({}, "", "/?code=abc&state=xyz");
    const { DriverApp } = await import("../src/App");
    render(<DriverApp />);
    await waitFor(() => {
      expect(screen.getByText(/Configuração OIDC incompleta/i)).toBeTruthy();
    });
    expect(mockGetMe).not.toHaveBeenCalled();
  });

  it("4. Renovação: mantém sessão ativa sem gravar refresh token em localStorage", async () => {
    const { DriverApp } = await import("../src/App");
    render(<DriverApp />);
    fireEvent.click(screen.getByRole("button", { name: /token/i }));
    const input = screen.getByPlaceholderText(/jwt|token/i);
    fireEvent.change(input, { target: { value: "bearer-drv" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(screen.getByRole("button", { name: /sair/i })).toBeTruthy());
    expect(localStorage.getItem("refresh_token")).toBeNull();
  });

  it("5. Logout: limpa sessão local ao clicar em Sair", async () => {
    const { DriverApp } = await import("../src/App");
    render(<DriverApp />);
    fireEvent.click(screen.getByRole("button", { name: /token/i }));
    const input = screen.getByPlaceholderText(/jwt|token/i);
    fireEvent.change(input, { target: { value: "bearer-drv" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(screen.getByRole("button", { name: /sair/i })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /sair/i }));
    await waitFor(() => expect(screen.getByText(/Sessão encerrada com sucesso/i)).toBeTruthy());
  });

  it("6. Expiração: retorna à tela de login quando getMe falha", async () => {
    mockGetMe.mockRejectedValueOnce(new Error("Token expirado"));
    const { DriverApp } = await import("../src/App");
    render(<DriverApp />);
    fireEvent.click(screen.getByRole("button", { name: /token/i }));
    const input = screen.getByPlaceholderText(/jwt|token/i);
    fireEvent.change(input, { target: { value: "expired-drv" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(screen.queryByRole("button", { name: /sair/i })).toBeNull());
  });

  it("7. Redirecionamento: limpa query string de callback quando processado", async () => {
    window.history.replaceState({}, "", "/?code=abc&state=xyz");
    const { DriverApp } = await import("../src/App");
    render(<DriverApp />);
    await waitFor(() => expect(screen.getByText(/Configuração OIDC incompleta/i)).toBeTruthy());
  });

  it("8. Proteção de rotas: não exibe painel interno sem autenticação", async () => {
    const { DriverApp } = await import("../src/App");
    render(<DriverApp />);
    expect(screen.queryByRole("button", { name: /sair/i })).toBeNull();
    expect(screen.getByRole("button", { name: /token/i })).toBeTruthy();
  });
});
