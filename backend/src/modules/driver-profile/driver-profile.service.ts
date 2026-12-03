import crypto from "node:crypto";

const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "root",
  "support",
  "suporte",
  "viagem",
  "viagemrastreada",
  "viagemsegura",
  "api",
  "system",
  "sistema",
  "null",
  "undefined",
  "driver",
  "motorista",
  "customer",
  "cliente",
  "org",
  "organization",
  "me",
  "public",
]);

const USERNAME_REGEX = /^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/;

export class DriverProfileDomainError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "DriverProfileDomainError";
  }
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(raw: string): string {
  const normalized = normalizeUsername(raw);
  if (normalized.length < 3 || normalized.length > 30) {
    throw new DriverProfileDomainError(400, "INVALID_USERNAME", "Username deve ter entre 3 e 30 caracteres.");
  }
  if (!USERNAME_REGEX.test(normalized)) {
    throw new DriverProfileDomainError(
      400,
      "INVALID_USERNAME",
      "Username deve conter apenas letras minúsculas, números, ponto, hífen ou underscore, iniciando e terminando com letra ou número.",
    );
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    throw new DriverProfileDomainError(400, "RESERVED_USERNAME", "Este username é reservado e não pode ser utilizado.");
  }
  return normalized;
}

export function generateConnectionCode(): string {
  return `VR-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
}

export interface DriverProfileEntity {
  id: string;
  userId: string;
  organizationId: string;
  displayName: string | null;
  username: string | null;
  bio: string | null;
  avatarUrl: string | null;
  serviceRegion: string | null;
  connectionCode: string | null;
  isPublicProfile: boolean;
  showDisplayName: boolean;
  showBio: boolean;
  showServiceRegion: boolean;
  showAvatar: boolean;
  vehicleType: string;
  ratingAverage: unknown;
}

export function buildPublicDriverProfile(profile: DriverProfileEntity) {
  if (!profile.isPublicProfile) {
    return null;
  }

  return {
    username: profile.username,
    connectionCode: profile.connectionCode,
    displayName: profile.showDisplayName ? profile.displayName : null,
    bio: profile.showBio ? profile.bio : null,
    serviceRegion: profile.showServiceRegion ? profile.serviceRegion : null,
    avatarUrl: profile.showAvatar ? profile.avatarUrl : null,
    vehicleType: profile.vehicleType,
    ratingAverage: profile.ratingAverage !== null && profile.ratingAverage !== undefined ? Number(profile.ratingAverage) : null,
  };
}
