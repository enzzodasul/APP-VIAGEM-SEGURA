import crypto from "node:crypto";
import { MembershipRole, ServiceRequestStatus } from "@prisma/client";

export class ServiceRequestDomainError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ServiceRequestDomainError";
  }
}

export function generateServiceTrackingCode(): string {
  return crypto.randomBytes(6).toString("hex").toUpperCase();
}

export function generateServiceSecurityPin(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function assertDriverCanRespondServiceRequest(params: {
  status: ServiceRequestStatus;
  expiresAt: Date;
  actorUserId: string;
  driverUserId: string;
  now?: Date;
}): void {
  const { status, expiresAt, actorUserId, driverUserId, now = new Date() } = params;

  if (driverUserId !== actorUserId) {
    throw new ServiceRequestDomainError(
      403,
      "FORBIDDEN",
      "Apenas o motorista destinatário pode responder a esta solicitação.",
    );
  }

  if (status !== ServiceRequestStatus.PENDING) {
    throw new ServiceRequestDomainError(
      409,
      "REQUEST_ALREADY_RESPONDED",
      `Esta solicitação já foi encerrada (estado atual: ${status}).`,
    );
  }

  if (expiresAt.getTime() <= now.getTime()) {
    throw new ServiceRequestDomainError(410, "REQUEST_EXPIRED", "Esta solicitação de serviço expirou.");
  }
}

export function assertRequesterCanCancelServiceRequest(params: {
  status: ServiceRequestStatus;
  requesterUserId: string;
  actorUserId: string;
  actorRole: MembershipRole;
  requestOrgId: string;
  actorOrgId: string;
}): void {
  const { status, requesterUserId, actorUserId, actorRole, requestOrgId, actorOrgId } = params;

  const isRequester = requesterUserId === actorUserId;
  const isOrgManager =
    requestOrgId === actorOrgId &&
    (actorRole === MembershipRole.OWNER || actorRole === MembershipRole.ADMIN || actorRole === MembershipRole.DISPATCHER);

  if (!isRequester && !isOrgManager) {
    throw new ServiceRequestDomainError(403, "FORBIDDEN", "Você não tem permissão para cancelar esta solicitação.");
  }

  if (status !== ServiceRequestStatus.PENDING) {
    throw new ServiceRequestDomainError(
      409,
      "REQUEST_ALREADY_RESPONDED",
      `Apenas solicitações pendentes podem ser canceladas (estado atual: ${status}).`,
    );
  }
}
