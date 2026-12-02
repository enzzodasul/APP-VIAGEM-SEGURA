import { createApiClient } from "@viagem-segura/api-client";

let inMemoryToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setApiToken(token: string | null) {
  inMemoryToken = token;
}

export function getApiToken(): string | null {
  return inMemoryToken;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export const apiClient = createApiClient({
  baseUrl: import.meta.env.VITE_API_URL ?? "",
  getToken: () => inMemoryToken,
  onUnauthorized: () => {
    inMemoryToken = null;
    unauthorizedHandler?.();
  },
});
