import crypto from "node:crypto";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { env } from "../../config/env.js";
import {
  createAuthToken,
  hashPassword,
  hashToken,
  issueSessionTokens,
  verifyPassword,
} from "./ownAuth.service.js";

const registerSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(2).max(120),
});

const loginSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(1).max(128),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(16).max(512),
});

const forgotPasswordSchema = z.object({
  email: z.string().email().max(255),
});

const resetPasswordSchema = z.object({
  token: z.string().min(16).max(512),
  newPassword: z.string().min(8).max(128),
});

const verifyEmailSchema = z.object({
  token: z.string().min(16).max(512),
});

export const ownAuthRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post("/register", async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Dados inválidos para cadastro.",
        details: parsed.error.flatten(),
      });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const { password, name } = parsed.data;

    const existing = await fastify.prisma.user.findUnique({ where: { email } });
    if (existing) {
      return reply.code(409).send({
        error: "EMAIL_ALREADY_EXISTS",
        message: "Já existe uma conta cadastrada com este e-mail.",
      });
    }

    const passwordHash = await hashPassword(password);
    const oidcSubject = `own:${crypto.randomUUID()}`;

    const user = await fastify.prisma.user.create({
      data: {
        email,
        fullName: name,
        oidcSubject,
        passwordHash,
      },
    });

    const verificationToken = await createAuthToken(fastify.prisma, user.id, "EMAIL_VERIFICATION");
    const tokens = await issueSessionTokens(fastify.prisma, user);

    return reply.code(201).send({
      user: {
        id: user.id,
        email: user.email,
        name: user.fullName,
        emailVerified: Boolean(user.emailVerifiedAt),
      },
      ...tokens,
      ...(process.env.NODE_ENV === "test" ? { verificationToken } : {}),
    });
  });

  fastify.post("/login", async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Informe e-mail e senha válidos.",
      });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const { password } = parsed.data;

    const user = await fastify.prisma.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash) {
      return reply.code(401).send({
        error: "INVALID_CREDENTIALS",
        message: "E-mail ou senha inválidos.",
      });
    }

    const valid = await verifyPassword(user.passwordHash, password);
    if (!valid) {
      return reply.code(401).send({
        error: "INVALID_CREDENTIALS",
        message: "E-mail ou senha inválidos.",
      });
    }

    const tokens = await issueSessionTokens(fastify.prisma, user);

    return reply.code(200).send({
      user: {
        id: user.id,
        email: user.email,
        name: user.fullName,
        emailVerified: Boolean(user.emailVerifiedAt),
      },
      ...tokens,
    });
  });

  fastify.post("/refresh", async (request, reply) => {
    const parsed = refreshSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Refresh token inválido.",
      });
    }

    const tokenHash = hashToken(parsed.data.refreshToken);
    const session = await fastify.prisma.authSession.findUnique({
      where: { refreshTokenHash: tokenHash },
      include: { user: true },
    });

    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      return reply.code(401).send({
        error: "INVALID_REFRESH_TOKEN",
        message: "Sessão expirada ou revogada.",
      });
    }

    await fastify.prisma.authSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    const tokens = await issueSessionTokens(fastify.prisma, session.user);
    return reply.code(200).send(tokens);
  });

  fastify.post("/logout", async (request, reply) => {
    const parsed = refreshSchema.safeParse(request.body ?? {});
    if (parsed.success) {
      const tokenHash = hashToken(parsed.data.refreshToken);
      await fastify.prisma.authSession.updateMany({
        where: { refreshTokenHash: tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return reply.code(200).send({ ok: true });
  });

  fastify.post("/forgot-password", async (request, reply) => {
    const parsed = forgotPasswordSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Informe um e-mail válido.",
      });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await fastify.prisma.user.findUnique({ where: { email } });

    let resetToken: string | undefined;
    if (user) {
      resetToken = await createAuthToken(fastify.prisma, user.id, "PASSWORD_RESET");
    }

    return reply.code(200).send({
      ok: true,
      message: "Se o e-mail existir, enviaremos instruções de redefinição.",
      ...(process.env.NODE_ENV === "test" && resetToken ? { resetToken } : {}),
    });
  });

  fastify.post("/reset-password", async (request, reply) => {
    const parsed = resetPasswordSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Token ou nova senha inválidos.",
      });
    }

    const tokenHash = hashToken(parsed.data.token);
    const authToken = await fastify.prisma.authToken.findUnique({
      where: { tokenHash },
    });

    if (
      !authToken ||
      authToken.type !== "PASSWORD_RESET" ||
      authToken.usedAt ||
      authToken.expiresAt <= new Date()
    ) {
      return reply.code(400).send({
        error: "INVALID_OR_EXPIRED_TOKEN",
        message: "Token de redefinição inválido ou expirado.",
      });
    }

    const passwordHash = await hashPassword(parsed.data.newPassword);
    const now = new Date();

    await fastify.prisma.$transaction([
      fastify.prisma.user.update({
        where: { id: authToken.userId },
        data: { passwordHash },
      }),
      fastify.prisma.authToken.update({
        where: { id: authToken.id },
        data: { usedAt: now },
      }),
      fastify.prisma.authSession.updateMany({
        where: { userId: authToken.userId, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);

    return reply.code(200).send({ ok: true });
  });

  fastify.post("/verify-email", async (request, reply) => {
    const parsed = verifyEmailSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Token de verificação inválido.",
      });
    }

    const tokenHash = hashToken(parsed.data.token);
    const authToken = await fastify.prisma.authToken.findUnique({
      where: { tokenHash },
    });

    if (
      !authToken ||
      authToken.type !== "EMAIL_VERIFICATION" ||
      authToken.usedAt ||
      authToken.expiresAt <= new Date()
    ) {
      return reply.code(400).send({
        error: "INVALID_OR_EXPIRED_TOKEN",
        message: "Token de verificação inválido ou expirado.",
      });
    }

    const now = new Date();
    await fastify.prisma.$transaction([
      fastify.prisma.user.update({
        where: { id: authToken.userId },
        data: { emailVerifiedAt: now },
      }),
      fastify.prisma.authToken.update({
        where: { id: authToken.id },
        data: { usedAt: now },
      }),
    ]);

    return reply.code(200).send({ ok: true });
  });
};
