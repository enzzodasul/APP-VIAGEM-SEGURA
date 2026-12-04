import { MembershipRole } from "@prisma/client";

export type CommercialMemberStatusType = "ACTIVE" | "REMOVED" | "BLOCKED";
export type CommercialInviteStatusType = "PENDING" | "ACCEPTED" | "REJECTED" | "REVOKED" | "EXPIRED";

export class CommercialNetworkDomainError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "CommercialNetworkDomainError";
  }
}

const MANAGER_ROLES = new Set<MembershipRole>([
  MembershipRole.OWNER,
  MembershipRole.ADMIN,
  MembershipRole.DISPATCHER,
]);

export function assertCanManageCommercialNetwork(role: MembershipRole): void {
  if (!MANAGER_ROLES.has(role)) {
    throw new CommercialNetworkDomainError(
      403,
      "FORBIDDEN",
      "Apenas gestores da organização (OWNER, ADMIN, DISPATCHER) podem gerenciar a rede comercial.",
    );
  }
}

export function validateCommercialInviteCreation(params: {
  memberStatus: CommercialMemberStatusType | null;
  hasPendingInvite: boolean;
}): void {
  if (params.memberStatus === "BLOCKED") {
    throw new CommercialNetworkDomainError(
      403,
      "DRIVER_BLOCKED",
      "Este motorista está bloqueado nesta organização e não pode ser convidado.",
    );
  }
  if (params.memberStatus === "ACTIVE") {
    throw new CommercialNetworkDomainError(
      409,
      "ALREADY_ACTIVE_MEMBER",
      "Este motorista já participa ativamente da rede comercial desta organização.",
    );
  }
  if (params.hasPendingInvite) {
    throw new CommercialNetworkDomainError(
      409,
      "DUPLICATE_PENDING_INVITE",
      "Já existe um convite pendente para este motorista nesta organização.",
    );
  }
}

export function assertDriverCanRespondCommercialInvite(params: {
  inviteStatus: CommercialInviteStatusType;
  expiresAt: Date;
  actorUserId: string;
  driverUserId: string;
  now?: Date;
}): void {
  const { inviteStatus, expiresAt, actorUserId, driverUserId, now = new Date() } = params;

  if (driverUserId !== actorUserId) {
    throw new CommercialNetworkDomainError(
      403,
      "FORBIDDEN",
      "Apenas o motorista destinatário pode responder a este convite.",
    );
  }

  if (inviteStatus !== "PENDING") {
    throw new CommercialNetworkDomainError(
      409,
      "INVALID_INVITE_STATE",
      `Este convite não está mais pendente (estado atual: ${inviteStatus}).`,
    );
  }

  if (expiresAt.getTime() <= now.getTime()) {
    throw new CommercialNetworkDomainError(410, "INVITE_EXPIRED", "Este convite comercial expirou.");
  }
}
