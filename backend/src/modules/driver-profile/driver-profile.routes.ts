import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { z } from "zod";
import { MembershipRole } from "@prisma/client";
import {
  buildPublicDriverProfile,
  DriverProfileDomainError,
  generateConnectionCode,
  normalizeUsername,
  validateUsername,
} from "./driver-profile.service.js";

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(80).optional(),
  username: z.string().trim().min(3).max(30).optional(),
  bio: z.string().trim().max(500).nullable().optional(),
  avatarUrl: z.string().trim().url().max(300).nullable().optional(),
  serviceRegion: z.string().trim().max(120).nullable().optional(),
});

const updatePrivacySchema = z.object({
  isPublicProfile: z.boolean().optional(),
  showDisplayName: z.boolean().optional(),
  showBio: z.boolean().optional(),
  showServiceRegion: z.boolean().optional(),
  showAvatar: z.boolean().optional(),
});

function handleError(err: unknown, reply: FastifyReply) {
  if (err instanceof DriverProfileDomainError) {
    return reply.code(err.statusCode).send({ error: err.code, message: err.message });
  }
  throw err;
}

export const driverProfileRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /driver-profile/me
  fastify.get("/me", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    if (org.role !== MembershipRole.DRIVER) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas motoristas possuem perfil profissional." });
    }

    const profile = await fastify.prisma.driverProfile.findUnique({
      where: { userId_organizationId: { userId: user.sub, organizationId: org.id } },
    });

    if (!profile) {
      return reply.code(404).send({ error: "NOT_FOUND", message: "Perfil de motorista não encontrado." });
    }

    return reply.code(200).send({ profile });
  });

  // PUT /driver-profile/me
  fastify.put("/me", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    if (org.role !== MembershipRole.DRIVER) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas o próprio motorista pode editar seu perfil." });
    }

    const parsed = updateProfileSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "BAD_REQUEST", message: parsed.error.issues[0]?.message ?? "Dados inválidos." });
    }

    try {
      const existing = await fastify.prisma.driverProfile.findUnique({
        where: { userId_organizationId: { userId: user.sub, organizationId: org.id } },
      });

      if (!existing) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Perfil de motorista não encontrado." });
      }

      let normalizedUsername = existing.username;
      if (parsed.data.username !== undefined) {
        normalizedUsername = validateUsername(parsed.data.username);
        const conflict = await fastify.prisma.driverProfile.findFirst({
          where: { username: normalizedUsername, NOT: { id: existing.id } },
          select: { id: true },
        });
        if (conflict) {
          throw new DriverProfileDomainError(409, "USERNAME_TAKEN", "Este username já está em uso.");
        }
      }

      const connectionCode = existing.connectionCode ?? generateConnectionCode();

      const updated = await fastify.prisma.driverProfile.update({
        where: { id: existing.id },
        data: {
          displayName: parsed.data.displayName !== undefined ? parsed.data.displayName : existing.displayName,
          username: normalizedUsername,
          bio: parsed.data.bio !== undefined ? parsed.data.bio : existing.bio,
          avatarUrl: parsed.data.avatarUrl !== undefined ? parsed.data.avatarUrl : existing.avatarUrl,
          serviceRegion: parsed.data.serviceRegion !== undefined ? parsed.data.serviceRegion : existing.serviceRegion,
          connectionCode,
        },
      });

      return reply.code(200).send({ profile: updated });
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // PATCH /driver-profile/me/privacy
  fastify.patch("/me/privacy", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    if (org.role !== MembershipRole.DRIVER) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas o próprio motorista pode alterar sua privacidade." });
    }

    const parsed = updatePrivacySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "BAD_REQUEST", message: "Configurações de privacidade inválidas." });
    }

    const existing = await fastify.prisma.driverProfile.findUnique({
      where: { userId_organizationId: { userId: user.sub, organizationId: org.id } },
    });

    if (!existing) {
      return reply.code(404).send({ error: "NOT_FOUND", message: "Perfil de motorista não encontrado." });
    }

    const updated = await fastify.prisma.driverProfile.update({
      where: { id: existing.id },
      data: parsed.data,
    });

    return reply.code(200).send({ profile: updated });
  });

  // PATCH /driver-profile/me/availability
  fastify.patch("/me/availability", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    if (org.role !== MembershipRole.DRIVER) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas motoristas podem alterar disponibilidade." });
    }

    const bodySchema = z.object({ isOnline: z.boolean() });
    const parsed = bodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "BAD_REQUEST", message: "Campo isOnline booleano é obrigatório." });
    }

    const existing = await fastify.prisma.driverProfile.findUnique({
      where: { userId_organizationId: { userId: user.sub, organizationId: org.id } },
    });
    if (!existing) {
      return reply.code(404).send({ error: "NOT_FOUND", message: "Perfil de motorista não encontrado." });
    }

    const updated = await fastify.prisma.driverProfile.update({
      where: { id: existing.id },
      data: { isOnline: parsed.data.isOnline },
      select: { id: true, isOnline: true, isApproved: true },
    });

    return reply.code(200).send({ availability: updated });
  });

  // POST /driver-profile/me/connection-code/regenerate
  fastify.post("/me/connection-code/regenerate", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    if (org.role !== MembershipRole.DRIVER) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas o próprio motorista pode regenerar seu código." });
    }

    const existing = await fastify.prisma.driverProfile.findUnique({
      where: { userId_organizationId: { userId: user.sub, organizationId: org.id } },
    });

    if (!existing) {
      return reply.code(404).send({ error: "NOT_FOUND", message: "Perfil de motorista não encontrado." });
    }

    const updated = await fastify.prisma.driverProfile.update({
      where: { id: existing.id },
      data: { connectionCode: generateConnectionCode() },
    });

    return reply.code(200).send({ connectionCode: updated.connectionCode });
  });

  // GET /driver-profile/public/:username
  fastify.get<{ Params: { username: string } }>("/public/:username", async (request, reply) => {
    const user = request.user;
    if (!user) {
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

    return reply.code(200).send({ profile: publicView });
  });

  // GET /driver-profile/me/vehicles
  fastify.get("/me/vehicles", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    const profile = await fastify.prisma.driverProfile.findUnique({
      where: { userId_organizationId: { userId: user.sub, organizationId: org.id } },
      select: { id: true },
    });
    if (!profile) {
      return reply.code(404).send({ error: "NOT_FOUND", message: "Perfil de motorista não encontrado." });
    }
    const vehicles = await fastify.prisma.driverVehicle.findMany({
      where: { driverProfileId: profile.id, isActive: true },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }],
    });
    return reply.code(200).send({ vehicles });
  });

  // POST /driver-profile/me/vehicles
  fastify.post("/me/vehicles", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    if (org.role !== MembershipRole.DRIVER) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas motoristas podem cadastrar veículos." });
    }
    const schema = z.object({
      vehicleType: z.string().min(2).max(40),
      brand: z.string().min(1).max(60),
      model: z.string().min(1).max(60),
      year: z.number().int().min(1980).max(2035).optional(),
      color: z.string().max(30).optional(),
      plateNumber: z.string().max(20).optional(),
      isPrimary: z.boolean().optional(),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "BAD_REQUEST", message: "Dados do veículo inválidos." });
    }
    const profile = await fastify.prisma.driverProfile.findUnique({
      where: { userId_organizationId: { userId: user.sub, organizationId: org.id } },
      select: { id: true },
    });
    if (!profile) {
      return reply.code(404).send({ error: "NOT_FOUND", message: "Perfil de motorista não encontrado." });
    }
    if (parsed.data.isPrimary) {
      await fastify.prisma.driverVehicle.updateMany({
        where: { driverProfileId: profile.id },
        data: { isPrimary: false },
      });
    }
    const vehicle = await fastify.prisma.driverVehicle.create({
      data: {
        driverProfileId: profile.id,
        vehicleType: parsed.data.vehicleType.trim(),
        brand: parsed.data.brand.trim(),
        model: parsed.data.model.trim(),
        year: parsed.data.year,
        color: parsed.data.color?.trim(),
        plateNumber: parsed.data.plateNumber?.trim(),
        isPrimary: Boolean(parsed.data.isPrimary),
      },
    });
    return reply.code(201).send({ vehicle });
  });

  // DELETE /driver-profile/me/vehicles/:id
  fastify.delete<{ Params: { id: string } }>("/me/vehicles/:id", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    const profile = await fastify.prisma.driverProfile.findUnique({
      where: { userId_organizationId: { userId: user.sub, organizationId: org.id } },
      select: { id: true },
    });
    if (!profile) {
      return reply.code(404).send({ error: "NOT_FOUND", message: "Perfil de motorista não encontrado." });
    }
    const deleted = await fastify.prisma.driverVehicle.updateMany({
      where: { id: request.params.id, driverProfileId: profile.id },
      data: { isActive: false, isPrimary: false },
    });
    if (deleted.count === 0) {
      return reply.code(404).send({ error: "NOT_FOUND", message: "Veículo não encontrado." });
    }
    return reply.code(200).send({ ok: true });
  });

  // PATCH /driver-profile/me/pricing
  fastify.patch("/me/pricing", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    if (org.role !== MembershipRole.DRIVER) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas motoristas podem configurar tarifas." });
    }
    const schema = z.object({
      pricingMode: z.enum(["PER_KM", "NEGOTIABLE"]),
      pricePerKmCents: z.number().int().min(0).max(100000),
      minimumFeeCents: z.number().int().min(0).max(500000).default(0),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "BAD_REQUEST", message: "Configuração de preço inválida." });
    }
    const updated = await fastify.prisma.driverProfile.update({
      where: { userId_organizationId: { userId: user.sub, organizationId: org.id } },
      data: {
        pricingMode: parsed.data.pricingMode,
        pricePerKmCents: parsed.data.pricePerKmCents,
        minimumFeeCents: parsed.data.minimumFeeCents,
      },
      select: { id: true, pricingMode: true, pricePerKmCents: true, minimumFeeCents: true },
    });
    return reply.code(200).send({ pricing: updated });
  });

  // PATCH /driver-profile/me/schedule
  fastify.patch("/me/schedule", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    if (org.role !== MembershipRole.DRIVER) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas motoristas podem configurar horários." });
    }
    const schema = z.object({ schedule: z.record(z.unknown()) });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "BAD_REQUEST", message: "Horários inválidos." });
    }
    const updated = await fastify.prisma.driverProfile.update({
      where: { userId_organizationId: { userId: user.sub, organizationId: org.id } },
      data: { scheduleJson: parsed.data.schedule as any },
      select: { id: true, scheduleJson: true },
    });
    return reply.code(200).send({ schedule: updated.scheduleJson });
  });
};
