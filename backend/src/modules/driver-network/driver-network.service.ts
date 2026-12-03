export type ConnectionStatusType = "PENDING" | "ACCEPTED" | "REJECTED" | "DISCONNECTED" | "BLOCKED";

export class DriverNetworkDomainError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "DriverNetworkDomainError";
  }
}

export interface ConnectionRecord {
  id: string;
  customerUserId: string;
  driverProfileId: string;
  status: ConnectionStatusType;
  requestedById: string;
  blockedByUserId: string | null;
  respondedAt: Date | null;
}

const REJECTION_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 horas para evitar assédio após rejeição

export function validateNewConnectionRequest(params: {
  customerUserId: string;
  driverUserId: string;
  isPublicProfile: boolean;
  existing: ConnectionRecord | null;
  now?: Date;
}): void {
  const { customerUserId, driverUserId, isPublicProfile, existing, now = new Date() } = params;

  if (customerUserId === driverUserId) {
    throw new DriverNetworkDomainError(400, "SELF_CONNECTION_NOT_ALLOWED", "Não é possível conectar-se à própria conta.");
  }

  if (!isPublicProfile && !existing) {
    throw new DriverNetworkDomainError(404, "DRIVER_NOT_FOUND", "Perfil público de motorista não encontrado.");
  }

  if (!existing) return;

  if (existing.status === "BLOCKED") {
    throw new DriverNetworkDomainError(403, "CONNECTION_BLOCKED", "Não é possível solicitar conexão devido a um bloqueio existente.");
  }

  if (existing.status === "PENDING") {
    throw new DriverNetworkDomainError(409, "CONNECTION_ALREADY_PENDING", "Já existe uma solicitação pendente para este motorista.");
  }

  if (existing.status === "ACCEPTED") {
    throw new DriverNetworkDomainError(409, "CONNECTION_ALREADY_ACCEPTED", "Vocês já estão conectados.");
  }

  if (existing.status === "REJECTED" && existing.respondedAt) {
    const elapsed = now.getTime() - existing.respondedAt.getTime();
    if (elapsed < REJECTION_COOLDOWN_MS) {
      throw new DriverNetworkDomainError(
        429,
        "REJECTION_COOLDOWN_ACTIVE",
        "Aguarde o período de intervalo antes de enviar uma nova solicitação após recusa.",
      );
    }
  }
}

export function assertConnectionParticipant(
  connection: ConnectionRecord,
  actorUserId: string,
  driverUserId: string,
): void {
  if (connection.customerUserId !== actorUserId && driverUserId !== actorUserId) {
    throw new DriverNetworkDomainError(403, "FORBIDDEN", "Você não tem permissão para acessar ou alterar esta conexão.");
  }
}

export function assertDriverCanRespond(
  connection: ConnectionRecord,
  actorUserId: string,
  driverUserId: string,
): void {
  if (driverUserId !== actorUserId) {
    throw new DriverNetworkDomainError(403, "FORBIDDEN", "Apenas o motorista destinatário pode responder à solicitação.");
  }
  if (connection.status !== "PENDING") {
    throw new DriverNetworkDomainError(409, "INVALID_CONNECTION_STATE", `Solicitação não está pendente (estado atual: ${connection.status}).`);
  }
}
