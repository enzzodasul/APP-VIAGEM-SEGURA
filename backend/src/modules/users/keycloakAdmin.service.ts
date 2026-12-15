import { env } from "../../config/env.js";

export interface KeycloakCreateUserInput {
  email: string;
  name: string;
  password?: string;
  enabled: boolean;
}

export class KeycloakAdminError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "KeycloakAdminError";
  }
}

function getKeycloakConfig() {
  if (
    !env.KEYCLOAK_ADMIN_URL ||
    !env.KEYCLOAK_ADMIN_REALM ||
    !env.KEYCLOAK_ADMIN_CLIENT_ID ||
    !env.KEYCLOAK_ADMIN_CLIENT_SECRET
  ) {
    throw new KeycloakAdminError(
      503,
      "KEYCLOAK_ADMIN_NOT_CONFIGURED",
      "Integração administrativa com Keycloak não configurada no servidor.",
    );
  }
  return {
    baseUrl: env.KEYCLOAK_ADMIN_URL.replace(/\/$/, ""),
    realm: env.KEYCLOAK_ADMIN_REALM,
    clientId: env.KEYCLOAK_ADMIN_CLIENT_ID,
    clientSecret: env.KEYCLOAK_ADMIN_CLIENT_SECRET,
  };
}

async function getAdminAccessToken(): Promise<string> {
  const cfg = getKeycloakConfig();
  const tokenUrl = `${cfg.baseUrl}/realms/${encodeURIComponent(cfg.realm)}/protocol/openid-connect/token`;
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
  });

  const res = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new KeycloakAdminError(502, "KEYCLOAK_AUTH_FAILED", "Falha ao autenticar serviço administrativo no Keycloak.");
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new KeycloakAdminError(502, "KEYCLOAK_AUTH_FAILED", "Token administrativo não retornado pelo Keycloak.");
  }
  return data.access_token;
}

export async function createKeycloakUser(input: KeycloakCreateUserInput): Promise<string> {
  const cfg = getKeycloakConfig();
  const token = await getAdminAccessToken();
  const url = `${cfg.baseUrl}/admin/realms/${encodeURIComponent(cfg.realm)}/users`;
  const [firstName, ...rest] = input.name.trim().split(/\s+/);
  const lastName = rest.join(" ") || firstName;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      username: input.email.toLowerCase(),
      email: input.email.toLowerCase(),
      firstName,
      lastName,
      enabled: input.enabled,
      emailVerified: true,
      ...(input.password
        ? { credentials: [{ type: "password", value: input.password, temporary: false }] }
        : { requiredActions: ["UPDATE_PASSWORD"] }),
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (res.status === 409) {
    throw new KeycloakAdminError(409, "EMAIL_ALREADY_EXISTS", "Já existe um usuário com este e-mail no Keycloak.");
  }
  if (!res.ok) {
    throw new KeycloakAdminError(502, "KEYCLOAK_CREATE_FAILED", "Falha ao criar usuário no Keycloak.");
  }

  const location = res.headers.get("location") ?? "";
  const sub = location.split("/").pop();
  if (!sub) {
    throw new KeycloakAdminError(502, "KEYCLOAK_SUB_MISSING", "Keycloak não retornou o identificador do usuário.");
  }
  return sub;
}

export async function sendKeycloakUpdatePasswordEmail(oidcSubject: string): Promise<void> {
  const cfg = getKeycloakConfig();
  const token = await getAdminAccessToken();
  const url = `${cfg.baseUrl}/admin/realms/${encodeURIComponent(cfg.realm)}/users/${encodeURIComponent(oidcSubject)}/execute-actions-email`;

  const res = await fetch(url, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(["UPDATE_PASSWORD"]),
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    throw new KeycloakAdminError(
      502,
      "KEYCLOAK_INVITE_FAILED",
      "Falha ao enviar convite de definição de senha pelo Keycloak.",
    );
  }
}

export async function updateKeycloakUser(
  oidcSubject: string,
  updates: { name?: string; enabled?: boolean },
): Promise<void> {
  const cfg = getKeycloakConfig();
  const token = await getAdminAccessToken();
  const url = `${cfg.baseUrl}/admin/realms/${encodeURIComponent(cfg.realm)}/users/${encodeURIComponent(oidcSubject)}`;
  const payload: Record<string, unknown> = {};
  if (updates.name !== undefined) {
    const [firstName, ...rest] = updates.name.trim().split(/\s+/);
    payload.firstName = firstName;
    payload.lastName = rest.join(" ") || firstName;
  }
  if (updates.enabled !== undefined) {
    payload.enabled = updates.enabled;
  }
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new KeycloakAdminError(502, "KEYCLOAK_UPDATE_FAILED", "Falha ao atualizar usuário no Keycloak.");
  }
}

export async function deleteKeycloakUser(oidcSubject: string): Promise<void> {
  try {
    const cfg = getKeycloakConfig();
    const token = await getAdminAccessToken();
    const url = `${cfg.baseUrl}/admin/realms/${encodeURIComponent(cfg.realm)}/users/${encodeURIComponent(oidcSubject)}`;
    await fetch(url, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    // Best-effort compensation
  }
}
