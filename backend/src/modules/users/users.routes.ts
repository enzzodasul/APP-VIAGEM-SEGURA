import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { MembershipRole, MembershipStatus } from "@prisma/client";
import {
  createKeycloakUser,
  deleteKeycloakUser,
  KeycloakAdminError,
  sendKeycloakUpdatePasswordEmail,
  updateKeycloakUser,
} from "./keycloakAdmin.service.js";

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(255),
  password: z
    .string()
    .min(8)
    .max(128)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  role: z.nativeEnum(MembershipRole),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  role: z.nativeEnum(MembershipRole).optional(),
  isActive: z.boolean().optional(),
});

export const usersRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    { config: { access: { resource: "users", action: "read" } } },
    async (request, reply) => {
      const org = request.org;
      if (!org) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }
      const memberships = await fastify.prisma.membership.findMany({
        where: { organizationId: org.id },
        include: {
          user: {
            select: { id: true, email: true, fullName: true, isActive: true, createdAt: true },
          },
        },
        orderBy: { createdAt: "desc" },
      });
      return reply.code(200).send({
        users: memberships.map((m) => ({
          id: m.user.id,
          email: m.user.email,
          name: m.user.fullName ?? m.user.email,
          isActive: m.user.isActive,
          role: m.role,
          membershipStatus: m.status,
          createdAt: m.user.createdAt,
        })),
      });
    },
  );

  fastify.get<{ Params: { id: string } }>(
    "/:id",
    { config: { access: { resource: "users", action: "read" } } },
    async (request, reply) => {
      const org = request.org;
      if (!org) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }
      const membership = await fastify.prisma.membership.findUnique({
        where: { userId_organizationId: { userId: request.params.id, organizationId: org.id } },
        include: {
          user: { select: { id: true, email: true, fullName: true, isActive: true, createdAt: true } },
        },
      });
      if (!membership) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Usuário não encontrado na organização." });
      }
      return reply.code(200).send({
        user: {
          id: membership.user.id,
          email: membership.user.email,
          name: membership.user.fullName ?? membership.user.email,
          isActive: membership.user.isActive,
          role: membership.role,
          membershipStatus: membership.status,
          createdAt: membership.user.createdAt,
        },
      });
    },
  );

  fastify.post(
    "/",
    { config: { access: { resource: "users", action: "create" } } },
    async (request, reply) => {
      const org = request.org;
      if (!org) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }
      const parsed = createUserSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "BAD_REQUEST",
          message: parsed.error.issues[0]?.message ?? "Dados inválidos.",
        });
      }

      const normalizedEmail = parsed.data.email.toLowerCase();
      const existing = await fastify.prisma.user.findUnique({
        where: { email: normalizedEmail },
        select: { id: true },
      });
      if (existing) {
        return reply.code(409).send({ error: "CONFLICT", message: "Já existe um usuário com este e-mail." });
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
              role: parsed.data.role,
              status: MembershipStatus.ACTIVE,
            },
          });
          if (parsed.data.role === MembershipRole.DRIVER) {
            await tx.driverProfile.create({
              data: { userId: user.id, organizationId: org.id, isApproved: true },
            });
          } else if (parsed.data.role === MembershipRole.CUSTOMER) {
            await tx.customerProfile.create({
              data: { userId: user.id, organizationId: org.id },
            });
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
            "Falha ao enviar convite de definição de senha após criação do usuário",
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
          isActive: created.isActive,
          role: parsed.data.role,
          membershipStatus: MembershipStatus.ACTIVE,
        },
        inviteSent,
        ...(inviteError ? { inviteError } : {}),
      });
    },
  );

  fastify.post<{ Params: { id: string } }>(
    "/:id/resend-invite",
    { config: { access: { resource: "users", action: "update" } } },
    async (request, reply) => {
      const org = request.org;
      if (!org) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }
      const membership = await fastify.prisma.membership.findUnique({
        where: { userId_organizationId: { userId: request.params.id, organizationId: org.id } },
        include: { user: true },
      });
      if (!membership) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Usuário não encontrado nesta organização." });
      }

      try {
        await sendKeycloakUpdatePasswordEmail(membership.user.oidcSubject);
        return reply.send({ inviteSent: true });
      } catch (err) {
        if (err instanceof KeycloakAdminError) {
          return reply.code(err.statusCode).send({ error: err.code, message: err.message });
        }
        throw err;
      }
    },
  );

  fastify.patch<{ Params: { id: string } }>(
    "/:id",
    { config: { access: { resource: "users", action: "update" } } },
    async (request, reply) => {
      const org = request.org;
      if (!org) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }
      const parsed = updateUserSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "BAD_REQUEST",
          message: parsed.error.issues[0]?.message ?? "Dados inválidos.",
        });
      }

      const membership = await fastify.prisma.membership.findUnique({
        where: { userId_organizationId: { userId: request.params.id, organizationId: org.id } },
        include: { user: true },
      });
      if (!membership) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Usuário não encontrado na organização." });
      }

      let keycloakUpdated = false;
      if (membership.user.oidcSubject && (parsed.data.name !== undefined || parsed.data.isActive !== undefined)) {
        try {
          await updateKeycloakUser(membership.user.oidcSubject, {
            name: parsed.data.name,
            enabled: parsed.data.isActive,
          });
          keycloakUpdated = true;
        } catch (err) {
          if (err instanceof KeycloakAdminError) {
            return reply.code(err.statusCode).send({ error: err.code, message: err.message });
          }
          throw err;
        }
      }

      try {
        const updated = await fastify.prisma.$transaction(async (tx) => {
          const user = await tx.user.update({
            where: { id: membership.user.id },
            data: {
              ...(parsed.data.name !== undefined ? { fullName: parsed.data.name } : {}),
              ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
            },
          });
          const nextMembership = await tx.membership.update({
            where: { userId_organizationId: { userId: membership.user.id, organizationId: org.id } },
            data: {
              ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
              ...(parsed.data.isActive !== undefined
                ? { status: parsed.data.isActive ? MembershipStatus.ACTIVE : MembershipStatus.SUSPENDED }
                : {}),
            },
          });
          return { user, membership: nextMembership };
        });

        return reply.code(200).send({
          user: {
            id: updated.user.id,
            email: updated.user.email,
            name: updated.user.fullName ?? updated.user.email,
            isActive: updated.user.isActive,
            role: updated.membership.role,
            membershipStatus: updated.membership.status,
          },
        });
      } catch (err) {
        if (keycloakUpdated && membership.user.oidcSubject) {
          try {
            await updateKeycloakUser(membership.user.oidcSubject, {
              name: membership.user.fullName ?? undefined,
              enabled: membership.user.isActive,
            });
          } catch {
            // Best-effort compensation
          }
        }
        throw err;
      }
    },
  );
};
