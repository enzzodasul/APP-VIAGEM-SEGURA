import crypto from "node:crypto";

export type InviteStatus = "ACTIVE" | "EXPIRED" | "REVOKED" | "EXHAUSTED";

export class DriverInviteDomainError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "DriverInviteDomainError";
  }
}

export function hashInviteToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateInviteTokenAndHash(): { token: string; tokenHash: string } {
  const token = crypto.randomBytes(32).toString("base64url");
  return { token, tokenHash: hashInviteToken(token) };
}

export function generateInviteCode(): string {
  return `INV-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

export interface DriverInviteEntity {
  id: string;
  driverProfileId: string;
  inviteCode: string;
  expiresAt: Date;
  revokedAt: Date | null;
  maxUses: number | null;
  usedCount: number;
}

export function deriveInviteStatus(invite: DriverInviteEntity, now = new Date()): InviteStatus {
  if (invite.revokedAt) return "REVOKED";
  if (invite.expiresAt.getTime() <= now.getTime()) return "EXPIRED";
  if (invite.maxUses !== null && invite.usedCount >= invite.maxUses) return "EXHAUSTED";
  return "ACTIVE";
}

export function assertInviteUsable(invite: DriverInviteEntity, now = new Date()): void {
  const status = deriveInviteStatus(invite, now);
  if (status === "REVOKED") {
    throw new DriverInviteDomainError(410, "INVITE_REVOKED", "Este convite foi revogado.");
  }
  if (status === "EXPIRED") {
    throw new DriverInviteDomainError(410, "INVITE_EXPIRED", "Este convite expirou.");
  }
  if (status === "EXHAUSTED") {
    throw new DriverInviteDomainError(410, "INVITE_EXHAUSTED", "Este convite atingiu o limite máximo de utilizações.");
  }
}

export function buildInviteShareUrl(token: string, baseUrl: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return `${cleanBase}/invite/${encodeURIComponent(token)}`;
}
