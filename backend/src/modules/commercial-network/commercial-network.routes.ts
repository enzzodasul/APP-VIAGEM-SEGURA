import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { z } from "zod";
import { CommercialInviteStatus, CommercialMemberStatus, MembershipRole } from "@prisma/client";
import { buildPublicDriverProfile, normalizeUsername } from "../driver-profile/driver-profile.service.js";
import { generateInviteTokenAndHash } from "../driver-invites/driver-invites.service.js";
import {
  assertCanManageCommercialNetwork,
  assertDriverCanRespondCommercialInvite,
  CommercialNetworkDomainError,
  validateCommercialInviteCreation,
} from "./commercial-network.service.js";

const createInviteSchema = z.object({
  username: z.string().trim().min(3).max(30),
  expiresInHours: z.coerce.number().int().min(1).max(720).default(168),
});

function handleError(err: unknown, reply: FastifyReply) {
  if (err instanceof CommercialNetworkDomainError) {
    return reply.code(err.statusCode).send({ error: err.code, message: err.message });
  }
  throw err;
}

export const commercialNetworkRoutes: FastifyPluginAsync = async (fastify) => {
  // POST /commercial-network/invites — Empresa convida motorista pelo username
  fastify.post("/invites", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }

    try {
      assertCanManageCommercialNetwork(org.role);

      const parsed = createInviteSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "BAD_REQUEST", message: "Dados de convite inválidos." });
      }

      const normalized = normalizeUsername(parsed.data.username);
      const driverProfile = await fastify.prisma.driverProfile.findFirst({
        where: { username: normalized },
      });
      if (!driverProfile) {
        return reply.code(404).send({ error: "DRIVER_NOT_FOUND", message: "Motorista não encontrado." });
      }

      const [member, pendingInvite] = await Promise.all([
        fastify.prisma.commercialNetworkMember.findUnique({
          where: {
            organizationId_driverProfileId: {
              organizationId: org.id,
              driverProfileId: driverProfile.id,
            },
          },
          select: { status: true },
        }),
        fastify.prisma.commercialNetworkInvite.findFirst({
          where: {
            organizationId: org.id,
            driverProfileId: driverProfile.id,
            status: CommercialInviteStatus.PENDING,
          },
          select: { id: true },
        }),
      ]);

      validateCommercialInviteCreation({
        memberStatus: member?.status ?? null,
        hasPendingInvite: Boolean(pendingInvite),
      });

      const { tokenHash } = generateInviteTokenAndHash();
      const expiresAt = new Date(Date.now() + parsed.data.expiresInHours * 60 * 60 * 1000);

      const invite = await fastify.prisma.commercialNetworkInvite.create({
        data: {
          organizationId: org.id,
          driverProfileId: driverProfile.id,
          invitedByUserId: user.sub,
          tokenHash,
          expiresAt,
        },
      });

      return reply.code(201).send({
        invite: {
          id: invite.id,
          organizationId: invite.organizationId,
          driverProfileId: invite.driverProfileId,
          status: invite.status,
          expiresAt: invite.expiresAt,
          createdAt: invite.createdAt,
        },
      });
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // GET /commercial-network/invites — Empresa lista convites enviados
  fastify.get("/invites", async (request, reply) => {
    const org = request.org;
    if (!request.user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }

    try {
      assertCanManageCommercialNetwork(org.role);

      const invites = await fastify.prisma.commercialNetworkInvite.findMany({
        where: { organizationId: org.id },
        orderBy: { createdAt: "desc" },
        take: 50,
      });

      return reply.code(200).send({ invites });
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // DELETE /commercial-network/invites/:id — Empresa revoga convite pendente
  fastify.delete<{ Params: { id: string } }>("/invites/:id", async (request, reply) => {
    const org = request.org;
    if (!request.user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }

    try {
      assertCanManageCommercialNetwork(org.role);

      const invite = await fastify.prisma.commercialNetworkInvite.findFirst({
        where: { id: request.params.id, organizationId: org.id },
      });
      if (!invite) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Convite não encontrado nesta organização." });
      }
      if (invite.status !== CommercialInviteStatus.PENDING) {
        return reply.code(409).send({ error: "INVALID_INVITE_STATE", message: "Apenas convites pendentes podem ser revogados." });
      }

      const updated = await fastify.prisma.commercialNetworkInvite.update({
        where: { id: invite.id },
        data: { status: CommercialInviteStatus.REVOKED, revokedAt: new Date() },
      });

      return reply.code(200).send({ invite: updated });
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // GET /commercial-network/members — Empresa lista participantes ativos
  fastify.get("/members", async (request, reply) => {
    const org = request.org;
    if (!request.user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }

    try {
      assertCanManageCommercialNetwork(org.role);

      const members = await fastify.prisma.commercialNetworkMember.findMany({
        where: { organizationId: org.id, status: CommercialMemberStatus.ACTIVE },
        include: { driverProfile: true },
        take: 50,
      });

      return reply.code(200).send({
        members: members.map((m) => ({
          id: m.id,
          driverProfileId: m.driverProfileId,
          status: m.status,
          joinedAt: m.joinedAt,
          driver: buildPublicDriverProfile(m.driverProfile),
        })),
      });
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // DELETE /commercial-network/members/:driverProfileId — Empresa remove participante preservando histórico
  fastify.delete<{ Params: { driverProfileId: string } }>("/members/:driverProfileId", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }

    try {
      assertCanManageCommercialNetwork(org.role);

      const member = await fastify.prisma.commercialNetworkMember.findUnique({
        where: {
          organizationId_driverProfileId: {
            organizationId: org.id,
            driverProfileId: request.params.driverProfileId,
          },
        },
      });
      if (!member || member.status !== CommercialMemberStatus.ACTIVE) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Participante ativo não encontrado nesta organização." });
      }

      const updated = await fastify.prisma.$transaction(async (tx) => {
        const res = await tx.commercialNetworkMember.update({
          where: { id: member.id },
          data: {
            status: CommercialMemberStatus.REMOVED,
            removedAt: new Date(),
            removedByUserId: user.sub,
          },
        });
        await tx.commercialNetworkEvent.create({
          data: {
            memberId: member.id,
            actorUserId: user.sub,
            fromStatus: CommercialMemberStatus.ACTIVE,
            toStatus: CommercialMemberStatus.REMOVED,
          },
        });
        return res;
      });

      return reply.code(200).send({ member: updated });
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // GET /commercial-network/driver/invites — Motorista lista convites comerciais recebidos
  fastify.get("/driver/invites", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    if (org.role !== MembershipRole.DRIVER) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas motoristas possuem convites comerciais recebidos." });
    }

    const profiles = await fastify.prisma.driverProfile.findMany({
      where: { userId: user.sub },
      select: { id: true },
    });
    const profileIds = profiles.map((p) => p.id);
    if (profileIds.length === 0) {
      return reply.code(200).send({ invites: [] });
    }

    const invites = await fastify.prisma.commercialNetworkInvite.findMany({
      where: { driverProfileId: { in: profileIds } },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return reply.code(200).send({ invites });
  });

  // POST /commercial-network/driver/invites/:id/accept — Motorista aceita convite
  fastify.post<{ Params: { id: string } }>("/driver/invites/:id/accept", async (request, reply) => {
    const user = request.user;
    if (!user) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }

    try {
      const invite = await fastify.prisma.commercialNetworkInvite.findUnique({
        where: { id: request.params.id },
        include: { driverProfile: { select: { userId: true } } },
      });
      if (!invite) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Convite comercial não encontrado." });
      }

      assertDriverCanRespondCommercialInvite({
        inviteStatus: invite.status,
        expiresAt: invite.expiresAt,
        actorUserId: user.sub,
        driverUserId: invite.driverProfile.userId,
      });

      const result = await fastify.prisma.$transaction(async (tx) => {
        const updatedInvite = await tx.commercialNetworkInvite.update({
          where: { id: invite.id },
          data: { status: CommercialInviteStatus.ACCEPTED, respondedAt: new Date() },
        });

        const existingMember = await tx.commercialNetworkMember.findUnique({
          where: {
            organizationId_driverProfileId: {
              organizationId: invite.organizationId,
              driverProfileId: invite.driverProfileId,
            },
          },
        });

        const member = existingMember
          ? await tx.commercialNetworkMember.update({
              where: { id: existingMember.id },
              data: { status: CommercialMemberStatus.ACTIVE, joinedAt: new Date(), removedAt: null },
            })
          : await tx.commercialNetworkMember.create({
              data: {
                organizationId: invite.organizationId,
                driverProfileId: invite.driverProfileId,
                status: CommercialMemberStatus.ACTIVE,
              },
            });

        await tx.commercialNetworkEvent.create({
          data: {
            memberId: member.id,
            actorUserId: user.sub,
            fromStatus: existingMember?.status ?? null,
            toStatus: CommercialMemberStatus.ACTIVE,
          },
        });

        return { invite: updatedInvite, member };
      });

      return reply.code(200).send(result);
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // POST /commercial-network/driver/invites/:id/reject — Motorista recusa convite
  fastify.post<{ Params: { id: string } }>("/driver/invites/:id/reject", async (request, reply) => {
    const user = request.user;
    if (!user) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }

    try {
      const invite = await fastify.prisma.commercialNetworkInvite.findUnique({
        where: { id: request.params.id },
        include: { driverProfile: { select: { userId: true } } },
      });
      if (!invite) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Convite comercial não encontrado." });
      }

      assertDriverCanRespondCommercialInvite({
        inviteStatus: invite.status,
        expiresAt: invite.expiresAt,
        actorUserId: user.sub,
        driverUserId: invite.driverProfile.userId,
      });

      const updated = await fastify.prisma.commercialNetworkInvite.update({
        where: { id: invite.id },
        data: { status: CommercialInviteStatus.REJECTED, respondedAt: new Date() },
      });
      return reply.code(200).send({ invite: updated });
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // GET /commercial-network/driver/networks — Motorista lista redes comerciais das quais participa
  fastify.get("/driver/networks", async (request, reply) => {
    const user = request.user;
    if (!user) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }

    const profiles = await fastify.prisma.driverProfile.findMany({
      where: { userId: user.sub },
      select: { id: true },
    });
    const profileIds = profiles.map((p) => p.id);
    if (profileIds.length === 0) {
      return reply.code(200).send({ networks: [] });
    }

    const memberships = await fastify.prisma.commercialNetworkMember.findMany({
      where: { driverProfileId: { in: profileIds }, status: CommercialMemberStatus.ACTIVE },
      take: 50,
    });
    return reply.code(200).send({ networks: memberships });
  });
};
