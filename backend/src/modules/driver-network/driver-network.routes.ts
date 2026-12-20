import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { z } from "zod";
import { ConnectionStatus, MembershipRole } from "@prisma/client";
import { buildPublicDriverProfile, normalizeUsername } from "../driver-profile/driver-profile.service.js";
import {
  assertConnectionParticipant,
  assertDriverCanRespond,
  DriverNetworkDomainError,
  validateNewConnectionRequest,
} from "./driver-network.service.js";

const requestConnectionSchema = z.object({
  username: z.string().trim().min(3).max(30),
});

function handleError(err: unknown, reply: FastifyReply) {
  if (err instanceof DriverNetworkDomainError) {
    return reply.code(err.statusCode).send({ error: err.code, message: err.message });
  }
  throw err;
}

export const driverNetworkRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /driver-network/drivers/:username — pesquisa perfil público de motorista
  fastify.get<{ Params: { username: string } }>("/drivers/:username", async (request, reply) => {
    if (!request.user) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }

    const normalized = normalizeUsername(request.params.username);
    const profile = await fastify.prisma.driverProfile.findFirst({
      where: { username: normalized },
    });

    if (!profile) {
      return reply.code(404).send({ error: "NOT_FOUND", message: "Perfil público não encontrado." });
    }

    const publicView = buildPublicDriverProfile(profile);
    if (!publicView) {
      return reply.code(404).send({ error: "NOT_FOUND", message: "Perfil público não encontrado." });
    }

    return reply.code(200).send({ driver: publicView });
  });

  // POST /driver-network/connections — CUSTOMER solicita conexão
  fastify.post("/connections", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    if (org.role !== MembershipRole.CUSTOMER) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas clientes podem solicitar conexão nesta fase." });
    }

    const parsed = requestConnectionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "BAD_REQUEST", message: "Username inválido." });
    }

    try {
      const normalized = normalizeUsername(parsed.data.username);
      const driverProfile = await fastify.prisma.driverProfile.findFirst({
        where: { username: normalized },
      });

      if (!driverProfile) {
        return reply.code(404).send({ error: "DRIVER_NOT_FOUND", message: "Perfil público de motorista não encontrado." });
      }

      const actorUserId = (request.org as { userId?: string } | undefined)?.userId ?? user.sub;
      const existing = await fastify.prisma.driverConnection.findUnique({
        where: {
          customerUserId_driverProfileId: {
            customerUserId: actorUserId,
            driverProfileId: driverProfile.id,
          },
        },
      });

      validateNewConnectionRequest({
        customerUserId: actorUserId,
        driverUserId: driverProfile.userId,
        isPublicProfile: driverProfile.isPublicProfile,
        existing,
      });

      const connection = existing
        ? await fastify.prisma.driverConnection.update({
            where: { id: existing.id },
            data: {
              status: ConnectionStatus.PENDING,
              requestedById: actorUserId,
              respondedAt: null,
              disconnectedAt: null,
            },
          })
        : await fastify.prisma.driverConnection.create({
            data: {
              customerUserId: actorUserId,
              driverProfileId: driverProfile.id,
              status: ConnectionStatus.PENDING,
              requestedById: actorUserId,
            },
          });

      return reply.code(201).send({ connection });
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // GET /driver-network/connections — lista conexões aceitas do usuário autenticado
  fastify.get("/connections", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }

    if (org.role === MembershipRole.CUSTOMER) {
      const connections = await fastify.prisma.driverConnection.findMany({
        where: { customerUserId: (org as { userId?: string }).userId ?? user.sub, status: ConnectionStatus.ACCEPTED },
        include: { driverProfile: true },
        take: 50,
      });
      return reply.code(200).send({
        connections: connections.map((c) => ({
          id: c.id,
          driverProfileId: c.driverProfileId,
          status: c.status,
          driver: buildPublicDriverProfile(c.driverProfile),
          createdAt: c.createdAt,
        })),
      });
    }

    if (org.role === MembershipRole.DRIVER) {
      const profile = await fastify.prisma.driverProfile.findUnique({
        where: { userId_organizationId: { userId: user.sub, organizationId: org.id } },
        select: { id: true },
      });
      if (!profile) {
        return reply.code(200).send({ connections: [] });
      }
      const connections = await fastify.prisma.driverConnection.findMany({
        where: { driverProfileId: profile.id, status: ConnectionStatus.ACCEPTED },
        take: 50,
      });
      return reply.code(200).send({ connections });
    }

    return reply.code(403).send({ error: "FORBIDDEN", message: "Empresas não têm acesso à rede pessoal de usuários." });
  });

  // GET /driver-network/requests/received — DRIVER lista solicitações pendentes recebidas
  fastify.get("/requests/received", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    if (org.role !== MembershipRole.DRIVER) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas motoristas possuem solicitações recebidas." });
    }

    const actorUserId = (org as { userId?: string }).userId ?? user.sub;
    const profile = await fastify.prisma.driverProfile.findUnique({
      where: { userId_organizationId: { userId: actorUserId, organizationId: org.id } },
      select: { id: true },
    });
    if (!profile) {
      return reply.code(200).send({ requests: [] });
    }

    const requests = await fastify.prisma.driverConnection.findMany({
      where: { driverProfileId: profile.id, status: ConnectionStatus.PENDING },
      include: { customer: { select: { id: true, fullName: true, email: true } } },
      take: 50,
    });
    return reply.code(200).send({ requests });
  });

  // GET /driver-network/requests/sent — CUSTOMER lista solicitações pendentes enviadas
  fastify.get("/requests/sent", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    if (org.role !== MembershipRole.CUSTOMER) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas clientes possuem solicitações enviadas." });
    }

    const actorUserId = (org as { userId?: string }).userId ?? user.sub;
    const requests = await fastify.prisma.driverConnection.findMany({
      where: { customerUserId: actorUserId, status: ConnectionStatus.PENDING },
      take: 50,
    });
    return reply.code(200).send({ requests });
  });

  // POST /driver-network/connections/:id/accept
  fastify.post<{ Params: { id: string } }>("/connections/:id/accept", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });

    try {
      const connection = await fastify.prisma.driverConnection.findUnique({
        where: { id: request.params.id },
        include: { driverProfile: { select: { userId: true } } },
      });
      if (!connection) return reply.code(404).send({ error: "NOT_FOUND", message: "Solicitação não encontrada." });

      const actorUserId = (request.org as { userId?: string } | undefined)?.userId ?? user.sub;
      assertDriverCanRespond(connection, actorUserId, connection.driverProfile.userId);

      const updated = await fastify.prisma.driverConnection.update({
        where: { id: connection.id },
        data: { status: ConnectionStatus.ACCEPTED, respondedAt: new Date() },
      });
      return reply.code(200).send({ connection: updated });
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // POST /driver-network/connections/:id/reject
  fastify.post<{ Params: { id: string } }>("/connections/:id/reject", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });

    try {
      const connection = await fastify.prisma.driverConnection.findUnique({
        where: { id: request.params.id },
        include: { driverProfile: { select: { userId: true } } },
      });
      if (!connection) return reply.code(404).send({ error: "NOT_FOUND", message: "Solicitação não encontrada." });

      const actorUserId = (request.org as { userId?: string } | undefined)?.userId ?? user.sub;
      assertDriverCanRespond(connection, actorUserId, connection.driverProfile.userId);

      const updated = await fastify.prisma.driverConnection.update({
        where: { id: connection.id },
        data: { status: ConnectionStatus.REJECTED, respondedAt: new Date() },
      });
      return reply.code(200).send({ connection: updated });
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // DELETE /driver-network/connections/:id — desconectar ou cancelar pendente
  fastify.delete<{ Params: { id: string } }>("/connections/:id", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });

    try {
      const connection = await fastify.prisma.driverConnection.findUnique({
        where: { id: request.params.id },
        include: { driverProfile: { select: { userId: true } } },
      });
      if (!connection) return reply.code(404).send({ error: "NOT_FOUND", message: "Conexão não encontrada." });

      assertConnectionParticipant(connection, user.sub, connection.driverProfile.userId);

      const updated = await fastify.prisma.driverConnection.update({
        where: { id: connection.id },
        data: { status: ConnectionStatus.DISCONNECTED, disconnectedAt: new Date() },
      });
      return reply.code(200).send({ connection: updated });
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // POST /driver-network/connections/:id/block
  fastify.post<{ Params: { id: string } }>("/connections/:id/block", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });

    try {
      const connection = await fastify.prisma.driverConnection.findUnique({
        where: { id: request.params.id },
        include: { driverProfile: { select: { userId: true } } },
      });
      if (!connection) return reply.code(404).send({ error: "NOT_FOUND", message: "Conexão não encontrada." });

      assertConnectionParticipant(connection, user.sub, connection.driverProfile.userId);

      const updated = await fastify.prisma.driverConnection.update({
        where: { id: connection.id },
        data: {
          status: ConnectionStatus.BLOCKED,
          blockedByUserId: user.sub,
          blockedAt: new Date(),
        },
      });
      return reply.code(200).send({ connection: updated });
    } catch (err) {
      return handleError(err, reply);
    }
  });
};
