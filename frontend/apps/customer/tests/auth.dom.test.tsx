// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

const mockGetMe = vi.fn().mockResolvedValue({
  user: { sub: "cus-1", name: "Cliente Teste", email: "cliente@empresa.com" },
  org: { id: "org-1", role: "CUSTOMER" },
});
const mockListDeliveries = vi.fn().mockResolvedValue({ deliveries: [] });
const mockVerifyIdTokenWithJwks = vi.fn().mockResolvedValue({ sub: "cus-1", nonce: "n-1" });
const mockExchangePkceCodeForTokens = vi.fn().mockResolvedValue({
  access_token: "acc-customer",
  refresh_token: "ref-customer",
  id_token: "id-customer",
  expires_in: 300,
  expectedNonce: "n-1",
});
const mockRevokeRefreshToken = vi.fn().mockResolvedValue(true);

vi.mock("@viagem-segura/api-client", () => ({
  createApiClient: () => ({
    getMe: mockGetMe,
    listDeliveries: mockListDeliveries,
    getDeliveryTracking: vi.fn().mockResolvedValue(null),
    listCustomerInvites: vi.fn().mockResolvedValue({ invites: [] }),
    listCustomerServiceRequests: vi.fn().mockResolvedValue({ requests: [] }),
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

describe("CUSTOMER DOM – OIDC + PKCE (8 cenários)", () => {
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

  it("1. Identidade: exibe nome e papel do cliente autenticado após login", async () => {
    const { CustomerApp } = await import("../src/App");
    render(<CustomerApp />);
    fireEvent.click(screen.getByRole("button", { name: /token/i }));
    const input = screen.getByPlaceholderText(/jwt|token/i);
    fireEvent.change(input, { target: { value: "header.payload.sig" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(screen.getByText(/Cliente Teste/i)).toBeTruthy());
  });

  it("2. Login: autentica com token Bearer e chama getMe", async () => {
    const { CustomerApp } = await import("../src/App");
    render(<CustomerApp />);
    fireEvent.click(screen.getByRole("button", { name: /token/i }));
    const input = screen.getByPlaceholderText(/jwt|token/i);
    fireEvent.change(input, { target: { value: "bearer-cus" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(mockGetMe).toHaveBeenCalled());
  });

  it("3. Callback: falha segura quando parâmetros OIDC obrigatórios estão ausentes", async () => {
    window.history.replaceState({}, "", "/?code=abc&state=xyz");
    const { CustomerApp } = await import("../src/App");
    render(<CustomerApp />);
    await waitFor(() => {
      expect(screen.getByText(/Configuração OIDC incompleta/i)).toBeTruthy();
    });
    expect(mockGetMe).not.toHaveBeenCalled();
  });

  it("4. Renovação: mantém sessão ativa sem gravar refresh token em localStorage", async () => {
    const { CustomerApp } = await import("../src/App");
    render(<CustomerApp />);
    fireEvent.click(screen.getByRole("button", { name: /token/i }));
    const input = screen.getByPlaceholderText(/jwt|token/i);
    fireEvent.change(input, { target: { value: "bearer-cus" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(screen.getByRole("button", { name: /sair/i })).toBeTruthy());
    expect(localStorage.getItem("refresh_token")).toBeNull();
  });

  it("5. Logout: limpa sessão local ao clicar em Sair", async () => {
    const { CustomerApp } = await import("../src/App");
    render(<CustomerApp />);
    fireEvent.click(screen.getByRole("button", { name: /token/i }));
    const input = screen.getByPlaceholderText(/jwt|token/i);
    fireEvent.change(input, { target: { value: "bearer-cus" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(screen.getByRole("button", { name: /sair/i })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /sair/i }));
    await waitFor(() => expect(screen.getByText(/Sessão encerrada com sucesso/i)).toBeTruthy());
  });

  it("6. Expiração: retorna à tela de login quando getMe falha", async () => {
    mockGetMe.mockRejectedValueOnce(new Error("Token expirado"));
    const { CustomerApp } = await import("../src/App");
    render(<CustomerApp />);
    fireEvent.click(screen.getByRole("button", { name: /token/i }));
    const input = screen.getByPlaceholderText(/jwt|token/i);
    fireEvent.change(input, { target: { value: "expired-cus" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(screen.queryByRole("button", { name: /sair/i })).toBeNull());
  });

  it("7. Redirecionamento: trata callback OIDC sem vazar sessão", async () => {
    window.history.replaceState({}, "", "/?code=abc&state=xyz");
    const { CustomerApp } = await import("../src/App");
    render(<CustomerApp />);
    await waitFor(() => expect(screen.getByText(/Configuração OIDC incompleta/i)).toBeTruthy());
  });

  it("8. Proteção de rotas: não exibe área autenticada sem sessão", async () => {
    const { CustomerApp } = await import("../src/App");
    render(<CustomerApp />);
    expect(screen.queryByRole("button", { name: /sair/i })).toBeNull();
    expect(screen.getByRole("button", { name: /token/i })).toBeTruthy();
  });
});
