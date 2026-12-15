import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { MembershipRole, MembershipStatus } from "@prisma/client";
import { env } from "../../config/env.js";
import {
  createKeycloakUser,
  deleteKeycloakUser,
  KeycloakAdminError,
  sendKeycloakUpdatePasswordEmail,
} from "../users/keycloakAdmin.service.js";

const registerBodySchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(255),
    password: z
      .string()
      .min(8)
      .max(128)
      .optional()
      .or(z.literal("").transform(() => undefined)),
    confirmPassword: z
      .string()
      .optional()
      .or(z.literal("").transform(() => undefined)),
  })
  .refine((d) => !d.password || d.password === d.confirmPassword, {
    message: "As senhas não conferem.",
    path: ["confirmPassword"],
  });

const RATE_LIMIT_WINDOW_SEC = 15 * 60;
const RATE_LIMIT_WINDOW_MS = RATE_LIMIT_WINDOW_SEC * 1000;
const RATE_LIMIT_MAX = 15;
const ipHits = new Map<string, { count: number; resetAt: number }>();

function checkMemoryRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = ipHits.get(ip);
  if (!entry || now > entry.resetAt) {
    ipHits.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX) {
    return false;
  }
  entry.count += 1;
  return true;
}

const RATE_LIMIT_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return current
`;

async function checkRateLimit(fastify: any, ip: string): Promise<"ok" | "limited" | "unavailable"> {
  const redis = fastify.redis;
  if (!redis) {
    return checkMemoryRateLimit(ip) ? "ok" : "limited";
  }
  try {
    const key = `ratelimit:public_register:${ip}`;
    const count =
      typeof redis.eval === "function"
        ? Number(await redis.eval(RATE_LIMIT_LUA, 1, key, RATE_LIMIT_WINDOW_SEC))
        : await (async () => {
            const c = await redis.incr(key);
            if (c === 1) await redis.expire(key, RATE_LIMIT_WINDOW_SEC);
            return c;
          })();
    return count <= RATE_LIMIT_MAX ? "ok" : "limited";
  } catch (err) {
    fastify.log.error({ err, ip }, "Redis rate limit check failed for public register");
    return "unavailable";
  }
}

export const publicRegisterRoutes: FastifyPluginAsync = async (fastify) => {
  async function handleRegister(
    role: typeof MembershipRole.DRIVER | typeof MembershipRole.CUSTOMER,
    request: any,
    reply: any,
  ) {
    const ip = request.ip ?? "unknown";
    const rl = await checkRateLimit(fastify, ip);
    if (rl === "limited") {
      return reply.code(429).send({
        error: "TOO_MANY_REQUESTS",
        message: "Muitas tentativas de cadastro. Aguarde alguns minutos.",
      });
    }
    if (rl === "unavailable") {
      return reply.code(503).send({
        error: "RATE_LIMIT_UNAVAILABLE",
        message: "Serviço de proteção temporariamente indisponível. Tente novamente em instantes.",
      });
    }

    const orgId = env.PUBLIC_SIGNUP_ORG_ID;
    if (!orgId) {
      return reply.code(503).send({
        error: "PUBLIC_SIGNUP_NOT_CONFIGURED",
        message: "Cadastro público não configurado no servidor.",
      });
    }

    const parsed = registerBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "BAD_REQUEST",
        message: parsed.error.issues[0]?.message ?? "Dados inválidos.",
      });
    }

    const org = await fastify.prisma.organization.findUnique({
      where: { id: orgId },
      select: { id: true, isActive: true },
    });
    if (!org || !org.isActive) {
      return reply.code(503).send({
        error: "PUBLIC_SIGNUP_ORG_NOT_FOUND",
        message: "Organização de cadastro público não encontrada ou inativa.",
      });
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const existing = await fastify.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });
    if (existing) {
      return reply.code(409).send({
        error: "CONFLICT",
        message: "Já existe um usuário com este e-mail.",
      });
    }

    let oidcSubject: string;
    try {
      oidcSubject = await createKeycloakUser({
        email: normalizedEmail,
        name: parsed.data.name,
        password: parsed.data.password,
        enabled: true,
      });
    } catch (err) {
      if (err instanceof KeycloakAdminError) {
        return reply.code(err.statusCode).send({ error: err.code, message: err.message });
      }
      throw err;
    }

    let created;
    try {
      created = await fastify.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: normalizedEmail,
            fullName: parsed.data.name,
            oidcSubject,
            isActive: true,
          },
        });
        await tx.membership.create({
          data: {
            userId: user.id,
            organizationId: org.id,
            role,
            status: MembershipStatus.ACTIVE,
          },
        });
        if (role === MembershipRole.DRIVER) {
          await tx.driverProfile.create({ data: { userId: user.id, organizationId: org.id } });
        } else {
          await tx.customerProfile.create({ data: { userId: user.id, organizationId: org.id } });
        }
        return user;
      });
    } catch (err) {
      await deleteKeycloakUser(oidcSubject);
      throw err;
    }

    let inviteSent = false;
    let inviteError: string | undefined;
    if (!parsed.data.password) {
      try {
        await sendKeycloakUpdatePasswordEmail(oidcSubject);
        inviteSent = true;
      } catch (err) {
        request.log.error(
          { err, userId: created.id, oidcSubject },
          "Falha ao enviar convite de definição de senha no cadastro público",
        );
        inviteError =
          err instanceof Error
            ? err.message
            : "Falha ao enviar convite de definição de senha.";
      }
    }

    return reply.code(201).send({
      user: {
        id: created.id,
        email: created.email,
        name: created.fullName ?? created.email,
        role,
      },
      inviteSent,
      ...(inviteError ? { inviteError } : {}),
    });
  }

  fastify.post("/register/driver", async (request, reply) =>
    handleRegister(MembershipRole.DRIVER, request, reply),
  );

  fastify.post("/register/customer", async (request, reply) =>
    handleRegister(MembershipRole.CUSTOMER, request, reply),
  );
};
