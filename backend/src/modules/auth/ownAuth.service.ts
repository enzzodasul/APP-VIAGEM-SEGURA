import crypto from "node:crypto";
import argon2 from "argon2";
import { SignJWT, jwtVerify } from "jose";
import type { PrismaClient } from "@prisma/client";
import { env } from "../../config/env.js";

const OWN_AUTH_ISSUER = "viagem-rastreada-auth";
const OWN_AUTH_AUDIENCE = "viagem-rastreada-api";
const ACCESS_TOKEN_TTL = "15m";
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000; // 1 hour

function getSecretKey(): Uint8Array {
  return new TextEncoder().encode(env.SESSION_SECRET);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export async function signOwnAccessToken(user: {
  id: string;
  oidcSubject: string;
  email: string;
  fullName: string | null;
}): Promise<string> {
  return new SignJWT({
    sub: user.oidcSubject,
    email: user.email,
    name: user.fullName ?? user.email,
    uid: user.id,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(OWN_AUTH_ISSUER)
    .setAudience(OWN_AUTH_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_TTL)
    .sign(getSecretKey());
}

export async function verifyOwnAccessToken(token: string): Promise<Record<string, unknown>> {
  const { payload } = await jwtVerify(token, getSecretKey(), {
    issuer: OWN_AUTH_ISSUER,
    audience: OWN_AUTH_AUDIENCE,
    algorithms: ["HS256"],
  });
  return payload as Record<string, unknown>;
}

export async function issueSessionTokens(
  prisma: PrismaClient,
  user: { id: string; oidcSubject: string; email: string; fullName: string | null },
): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
  const accessToken = await signOwnAccessToken(user);
  const refreshToken = generateOpaqueToken();
  const refreshTokenHash = hashToken(refreshToken);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

  await prisma.authSession.create({
    data: {
      userId: user.id,
      refreshTokenHash,
      expiresAt,
    },
  });

  return {
    accessToken,
    refreshToken,
    expiresIn: 15 * 60,
  };
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export async function createAuthToken(
  prisma: PrismaClient,
  userId: string,
  type: "EMAIL_VERIFICATION" | "PASSWORD_RESET",
): Promise<string> {
  const rawToken = generateOpaqueToken();
  const tokenHash = hashToken(rawToken);
  const ttl = type === "EMAIL_VERIFICATION" ? EMAIL_VERIFY_TTL_MS : PASSWORD_RESET_TTL_MS;

  await prisma.authToken.create({
    data: {
      userId,
      type,
      tokenHash,
      expiresAt: new Date(Date.now() + ttl),
    },
  });

  return rawToken;
}
