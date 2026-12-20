import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { z } from "zod";
import { MembershipRole } from "@prisma/client";
import { buildPublicDriverProfile } from "../driver-profile/driver-profile.service.js";
import {
  assertInviteUsable,
  buildInviteShareUrl,
  deriveInviteStatus,
  DriverInviteDomainError,
  generateInviteCode,
  generateInviteTokenAndHash,
  hashInviteToken,
} from "./driver-invites.service.js";

const createInviteSchema = z.object({
  expiresInHours: z.coerce.number().int().min(1).max(720).default(168),
  maxUses: z.coerce.number().int().min(1).max(1000).nullable().optional(),
});

const resolveCodeSchema = z.object({
  code: z.string().trim().min(4).max(32),
});

function handleError(err: unknown, reply: FastifyReply) {
  if (err instanceof DriverInviteDomainError) {
    return reply.code(err.statusCode).send({ error: err.code, message: err.message });
  }
  throw err;
}

export const driverInvitesRoutes: FastifyPluginAsync = async (fastify) => {
  // POST /driver-invites — DRIVER cria convite
  fastify.post("/", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    if (org.role !== MembershipRole.DRIVER) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas motoristas podem gerar convites." });
    }

    const parsed = createInviteSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "BAD_REQUEST", message: "Parâmetros de convite inválidos." });
    }

    const profile = await fastify.prisma.driverProfile.findUnique({
      where: { userId_organizationId: { userId: (org as { userId?: string }).userId ?? user.sub, organizationId: org.id } },
      select: { id: true },
    });
    if (!profile) {
      return reply.code(404).send({ error: "NOT_FOUND", message: "Perfil de motorista não encontrado." });
    }

    const { token, tokenHash } = generateInviteTokenAndHash();
    const inviteCode = generateInviteCode();
    const expiresAt = new Date(Date.now() + parsed.data.expiresInHours * 60 * 60 * 1000);

    const invite = await fastify.prisma.driverInvite.create({
      data: {
        driverProfileId: profile.id,
        tokenHash,
        inviteCode,
        expiresAt,
        maxUses: parsed.data.maxUses ?? null,
      },
    });

    const baseUrl = process.env.CUSTOMER_APP_URL ?? "http://localhost:5175";
    return reply.code(201).send({
      invite: {
        id: invite.id,
        inviteCode: invite.inviteCode,
        expiresAt: invite.expiresAt,
        maxUses: invite.maxUses,
        usedCount: invite.usedCount,
        status: deriveInviteStatus(invite),
        createdAt: invite.createdAt,
      },
      token,
      shareUrl: buildInviteShareUrl(token, baseUrl),
    });
  });

  // GET /driver-invites/me — DRIVER lista seus convites
  fastify.get("/me", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    if (org.role !== MembershipRole.DRIVER) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas motoristas podem listar seus convites." });
    }

    const profile = await fastify.prisma.driverProfile.findUnique({
      where: { userId_organizationId: { userId: (org as { userId?: string }).userId ?? user.sub, organizationId: org.id } },
      select: { id: true },
    });
    if (!profile) {
      return reply.code(200).send({ invites: [] });
    }

    const invites = await fastify.prisma.driverInvite.findMany({
      where: { driverProfileId: profile.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return reply.code(200).send({
      invites: invites.map((inv) => ({
        id: inv.id,
        inviteCode: inv.inviteCode,
        expiresAt: inv.expiresAt,
        revokedAt: inv.revokedAt,
        maxUses: inv.maxUses,
        usedCount: inv.usedCount,
        status: deriveInviteStatus(inv),
        createdAt: inv.createdAt,
      })),
    });
  });

  // GET /driver-invites/:token — resolve convite por token
  fastify.get<{ Params: { token: string } }>("/:token", async (request, reply) => {
    if (!request.user) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }

    try {
      const tokenHash = hashInviteToken(request.params.token);
      const invite = await fastify.prisma.driverInvite.findUnique({
        where: { tokenHash },
        include: { driverProfile: true },
      });

      if (!invite) {
        return reply.code(404).send({ error: "INVITE_NOT_FOUND", message: "Convite inválido ou não encontrado." });
      }

      assertInviteUsable(invite);

      const publicDriver = buildPublicDriverProfile(invite.driverProfile);
      if (!publicDriver) {
        return reply.code(404).send({ error: "INVITE_NOT_FOUND", message: "Perfil público não disponível." });
      }

      await fastify.prisma.driverInvite.update({
        where: { id: invite.id },
        data: { usedCount: { increment: 1 }, lastUsedAt: new Date() },
      });

      return reply.code(200).send({ driver: publicDriver });
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // POST /driver-invites/resolve — resolve convite por código manual
  fastify.post("/resolve", async (request, reply) => {
    if (!request.user) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }

    const parsed = resolveCodeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "BAD_REQUEST", message: "Código de convite inválido." });
    }

    try {
      const inviteCode = parsed.data.code.toUpperCase();
      const invite = await fastify.prisma.driverInvite.findUnique({
        where: { inviteCode },
        include: { driverProfile: true },
      });

      if (!invite) {
        return reply.code(404).send({ error: "INVITE_NOT_FOUND", message: "Convite inválido ou não encontrado." });
      }

      assertInviteUsable(invite);

      const publicDriver = buildPublicDriverProfile(invite.driverProfile);
      if (!publicDriver) {
        return reply.code(404).send({ error: "INVITE_NOT_FOUND", message: "Perfil público não disponível." });
      }

      await fastify.prisma.driverInvite.update({
        where: { id: invite.id },
        data: { usedCount: { increment: 1 }, lastUsedAt: new Date() },
      });

      return reply.code(200).send({ driver: publicDriver });
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // DELETE /driver-invites/:id — DRIVER revoga seu convite
  fastify.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    if (org.role !== MembershipRole.DRIVER) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas motoristas podem revogar convites." });
    }

    const invite = await fastify.prisma.driverInvite.findUnique({
      where: { id: request.params.id },
      include: { driverProfile: { select: { userId: true } } },
    });

    if (!invite) {
      return reply.code(404).send({ error: "NOT_FOUND", message: "Convite não encontrado." });
    }
    if (invite.driverProfile.userId !== ((org as { userId?: string }).userId ?? user.sub)) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Você não pode revogar convites de outro motorista." });
    }

    const updated = await fastify.prisma.driverInvite.update({
      where: { id: invite.id },
      data: { revokedAt: invite.revokedAt ?? new Date() },
    });

    return reply.code(200).send({
      invite: {
        id: updated.id,
        status: deriveInviteStatus(updated),
        revokedAt: updated.revokedAt,
      },
    });
  });
};
