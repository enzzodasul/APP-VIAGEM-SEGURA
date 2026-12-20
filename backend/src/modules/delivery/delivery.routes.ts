// Delivery routes – protected CRUD endpoints
// ---------------------------------------------------------------
// Each route declares its required permission via route `config.access`.
// The global ACL plugin reads this config in its preHandler hook.
//
// Handlers perform Prisma queries scoped by the organisation
// resolved in `orgContextPlugin`.
// ---------------------------------------------------------------

import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { fetchValhallaRoutes } from "../routes/routing.service.js";
import crypto from "node:crypto";
import { z } from "zod";
import { AssignmentStatus, DeliveryStatus, MembershipRole } from "@prisma/client";
import {
  assignDriverToDelivery,
  DeliveryDomainError,
  deliveryPublicSelect,
  transitionDeliveryStatus,
  unassignDriverFromDelivery,
} from "./delivery.lifecycle.js";

/** Generate a random alphanumeric tracking code (12 chars). */
function generateTrackingCode(): string {
  return crypto.randomBytes(6).toString("hex").toUpperCase();
}

/** Generate a 6-digit numeric security PIN. */
function generateSecurityPin(): string {
  const num = crypto.randomInt(0, 1_000_000);
  return num.toString().padStart(6, "0");
}

const transitionBodySchema = z.object({
  targetStatus: z.nativeEnum(DeliveryStatus),
  reason: z.string().max(255).optional(),
  securityPin: z.string().regex(/^\d{4,6}$/, "PIN deve possuir entre 4 e 6 dígitos numéricos").optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

const assignBodySchema = z.object({
  driverUserId: z.string().min(1, "driverUserId é obrigatório"),
});

function handleDomainError(err: unknown, reply: FastifyReply) {
  if (err instanceof DeliveryDomainError) {
    return reply.code(err.statusCode).send({ error: err.code, message: err.message });
  }
  throw err;
}

async function resolveDbUserId(prisma: any, sub: string): Promise<string> {
  if (!sub.startsWith("own:")) return sub;
  const u = await prisma.user.findUnique({ where: { oidcSubject: sub }, select: { id: true } });
  return u?.id ?? sub;
}

export const deliveryRoutes: FastifyPluginAsync = async (fastify) => {
  // ---------- DRIVER ACTIVE DELIVERY (GET /driver/active) ----------
  fastify.get(
    "/driver/active",
    { config: { access: { resource: "delivery", action: "read" } } },
    async (request, reply) => {
      const org = request.org;
      const user = request.user;
      if (!org || !user) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }
      const resolvedUserId = await resolveDbUserId(fastify.prisma, user.sub);
      const driverProfile = await fastify.prisma.driverProfile.findUnique({
        where: { userId_organizationId: { userId: resolvedUserId, organizationId: org.id } },
        select: { id: true },
      });
      if (!driverProfile) {
        return reply.code(200).send({ delivery: null });
      }
      const activeAssignment = await fastify.prisma.deliveryAssignment.findFirst({
        where: {
          driverId: driverProfile.id,
          status: AssignmentStatus.ACCEPTED,
          delivery: {
            organizationId: org.id,
            status: {
              in: [
                DeliveryStatus.CREATED,
                DeliveryStatus.READY,
                DeliveryStatus.DISPATCHED,
                DeliveryStatus.IN_TRANSIT,
              ],
            },
          },
        },
        include: { delivery: true },
        orderBy: { assignedAt: "desc" },
      });
      return reply.code(200).send({ delivery: activeAssignment?.delivery ?? null });
    },
  );

  // ---------- ROUTE GEOMETRY (GET /:id/route) ----------
  fastify.get<{ Params: { id: string } }>(
    "/:id/route",
    { config: { access: { resource: "delivery", action: "read" } } },
    async (request, reply) => {
      const org = request.org;
      if (!org) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }
      const delivery = await fastify.prisma.delivery.findFirst({
        where: { id: request.params.id, organizationId: org.id },
        select: {
          id: true,
          pickupLatitude: true,
          pickupLongitude: true,
          dropoffLatitude: true,
          dropoffLongitude: true,
        },
      });
      if (!delivery) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Delivery not found" });
      }
      const pLat = Number(delivery.pickupLatitude);
      const pLng = Number(delivery.pickupLongitude);
      const dLat = Number(delivery.dropoffLatitude);
      const dLng = Number(delivery.dropoffLongitude);
      if (!Number.isFinite(pLat) || !Number.isFinite(pLng) || !Number.isFinite(dLat) || !Number.isFinite(dLng)) {
        return reply.code(400).send({ error: "INVALID_COORDS", message: "Coordenadas da entrega inválidas." });
      }
      try {
        const routes = await fetchValhallaRoutes(
          { lat: pLat, lng: pLng },
          { lat: dLat, lng: dLng },
        );
        const first = routes[0];
        return reply.code(200).send({
          provider: "VALHALLA",
          distanceKm: first ? Math.round((first.distanceMeters / 1000) * 100) / 100 : null,
          routePoints: first?.geometryPoints ?? [],
        });
      } catch (err) {
        return reply.code(502).send({
          error: "ROUTING_UNAVAILABLE",
          message: err instanceof Error ? err.message : "Serviço Valhalla indisponível.",
        });
      }
    },
  );

  // ---------- LIST (GET /) ----------
  fastify.get<{ Querystring: { status?: string; limit?: string; offset?: string } }>(
    "/",
    { config: { access: { resource: "delivery", action: "read" } } },
    async (request, reply) => {
      const org = request.org;
      const user = request.user;
      if (!org || !user) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }

      const where: Record<string, unknown> = { organizationId: org.id };
      if (request.query.status) {
        const validStatus = Object.values(DeliveryStatus).includes(request.query.status as DeliveryStatus);
        if (!validStatus) {
          return reply.code(400).send({ error: "BAD_REQUEST", message: "Invalid status filter" });
        }
        where.status = request.query.status;
      }

      if (org.role === MembershipRole.CUSTOMER && fastify.prisma.customerProfile) {
        const resolvedUserId = await resolveDbUserId(fastify.prisma, user.sub);
        const customerProfile = await fastify.prisma.customerProfile.findUnique({
          where: { userId_organizationId: { userId: resolvedUserId, organizationId: org.id } },
          select: { id: true },
        });
        if (!customerProfile) {
          return reply.code(200).send({ deliveries: [], total: 0 });
        }
        where.customerId = customerProfile.id;
      }

      const take = Math.min(Math.max(Number(request.query.limit) || 50, 1), 100);
      const skip = Math.max(Number(request.query.offset) || 0, 0);

      const deliveries = await fastify.prisma.delivery.findMany({
        where,
        select: deliveryPublicSelect,
        orderBy: { createdAt: "desc" },
        take,
        skip,
      });

      return reply.code(200).send({ deliveries, total: deliveries.length });
    },
  );

  // ---------- READ (GET /:id) ----------
  fastify.get<{ Params: { id: string } }>(
    "/:id",
    { config: { access: { resource: "delivery", action: "read" } } },
    async (request, reply) => {
      const { id } = request.params;
      const org = request.org;
      if (!org) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing org context" });
      }

      const delivery = await fastify.prisma.delivery.findFirst({
        where: { id, organizationId: org.id },
        select: deliveryPublicSelect,
      });
      if (!delivery) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Delivery not found" });
      }
      return reply.send(delivery);
    },
  );

  // ---------- CREATE (POST /) ----------
  fastify.post(
    "/",
    { config: { access: { resource: "delivery", action: "create" } } },
    async (request, reply) => {
      const org = request.org;
      if (!org) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing org context" });
      }

      const body = request.body as Record<string, unknown> | undefined;
      if (!body) {
        return reply.code(400).send({ error: "BAD_REQUEST", message: "Request body required" });
      }

      const customerId      = body.customerId      as string | undefined;
      const pickupAddress   = body.pickupAddress   as string | undefined;
      const pickupLatitude  = body.pickupLatitude  as number | undefined;
      const pickupLongitude = body.pickupLongitude as number | undefined;
      const dropoffAddress  = body.dropoffAddress  as string | undefined;
      const dropoffLatitude = body.dropoffLatitude as number | undefined;
      const dropoffLongitude= body.dropoffLongitude as number | undefined;

      if (
        !customerId ||
        !pickupAddress ||
        pickupLatitude == null ||
        pickupLongitude == null ||
        !dropoffAddress ||
        dropoffLatitude == null ||
        dropoffLongitude == null
      ) {
        return reply.code(400).send({
          error: "BAD_REQUEST",
          message:
            "Missing required fields: customerId, pickupAddress, pickupLatitude, " +
            "pickupLongitude, dropoffAddress, dropoffLatitude, dropoffLongitude",
        });
      }

      const trackingCode = generateTrackingCode();
      const securityPin  = generateSecurityPin();

      const delivery = await (fastify.prisma.delivery.create as Function)({
        data: {
          organizationId: org.id,
          customerId,
          trackingCode,
          securityPin,
          pickupAddress,
          pickupLatitude,
          pickupLongitude,
          dropoffAddress,
          dropoffLatitude,
          dropoffLongitude,
          vehicleType: (body.vehicleType as string) ?? undefined,
          packageDetails: (body.packageDetails as string) ?? undefined,
          estimatedMinutes: (body.estimatedMinutes as number) ?? undefined,
        },
        select: {
          id: true,
          organizationId: true,
          customerId: true,
          trackingCode: true,
          status: true,
          vehicleType: true,
          pickupAddress: true,
          dropoffAddress: true,
          createdAt: true,
          // securityPin excluded from response
        },
      });
      return reply.code(201).send(delivery);
    },
  );

  // ---------- UPDATE (PATCH /:id) ----------
  fastify.patch<{ Params: { id: string } }>(
    "/:id",
    { config: { access: { resource: "delivery", action: "update" } } },
    async (request, reply) => {
      const { id } = request.params;
      const org = request.org;
      if (!org) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing org context" });
      }

      const body = request.body as Record<string, unknown> | undefined;
      const allowedFields: Record<string, unknown> = {};
      if (body?.status !== undefined) allowedFields.status = body.status;
      if (body?.pickupAddress !== undefined) allowedFields.pickupAddress = body.pickupAddress;
      if (body?.dropoffAddress !== undefined) allowedFields.dropoffAddress = body.dropoffAddress;
      if (body?.packageDetails !== undefined) allowedFields.packageDetails = body.packageDetails;

      const result = await fastify.prisma.delivery.updateMany({
        where: { id, organizationId: org.id },
        data: allowedFields as any,
      });
      if (result.count === 0) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Delivery not found or not owned" });
      }
      const updated = await fastify.prisma.delivery.findFirst({
        where: { id, organizationId: org.id },
        select: deliveryPublicSelect,
      });
      return reply.send(updated);
    },
  );

  // ---------- DELETE (DELETE /:id) ----------
  fastify.delete<{ Params: { id: string } }>(
    "/:id",
    { config: { access: { resource: "delivery", action: "delete" } } },
    async (request, reply) => {
      const { id } = request.params;
      const org = request.org;
      if (!org) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing org context" });
      }

      const result = await fastify.prisma.delivery.deleteMany({
        where: { id, organizationId: org.id },
      });
      if (result.count === 0) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Delivery not found or not owned" });
      }
      return reply.code(204).send();
    },
  );

  // ---------- TRANSITION STATUS (POST /:id/transition) ----------
  fastify.post<{ Params: { id: string } }>(
    "/:id/transition",
    { config: { access: { resource: "delivery", action: "update" } } },
    async (request, reply) => {
      const org = request.org;
      const user = request.user;
      if (!org || !user) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }

      const parsed = transitionBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "BAD_REQUEST",
          message: parsed.error.issues[0]?.message ?? "Invalid transition payload",
        });
      }

      try {
        const result = await transitionDeliveryStatus(fastify.prisma, {
          deliveryId: request.params.id,
          organizationId: org.id,
          actorUserId: user.sub,
          actorRole: org.role,
          targetStatus: parsed.data.targetStatus,
          reason: parsed.data.reason,
          securityPin: parsed.data.securityPin,
          latitude: parsed.data.latitude,
          longitude: parsed.data.longitude,
        });
        return reply.code(200).send(result);
      } catch (err) {
        return handleDomainError(err, reply);
      }
    },
  );

  // ---------- EVENTS HISTORY (GET /:id/events) ----------
  fastify.get<{ Params: { id: string } }>(
    "/:id/events",
    { config: { access: { resource: "delivery", action: "read" } } },
    async (request, reply) => {
      const org = request.org;
      const user = request.user;
      if (!org || !user) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }

      const delivery = await fastify.prisma.delivery.findFirst({
        where: { id: request.params.id, organizationId: org.id },
        select: { id: true, customerId: true },
      });

      if (!delivery) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Delivery not found" });
      }

      if (org.role === MembershipRole.CUSTOMER && fastify.prisma.customerProfile) {
        const resolvedUserId = await resolveDbUserId(fastify.prisma, user.sub);
        const customerProfile = await fastify.prisma.customerProfile.findUnique({
          where: { userId_organizationId: { userId: resolvedUserId, organizationId: org.id } },
          select: { id: true },
        });
        if (!customerProfile || customerProfile.id !== delivery.customerId) {
          return reply.code(403).send({ error: "FORBIDDEN", message: "Cannot access another customer's delivery" });
        }
      }

      const events = await fastify.prisma.deliveryEvent.findMany({
        where: { deliveryId: delivery.id },
        orderBy: { createdAt: "asc" },
      });

      return reply.code(200).send({ events });
    },
  );

  // ---------- ASSIGN DRIVER (POST /:id/assign) ----------
  fastify.post<{ Params: { id: string } }>(
    "/:id/assign",
    { config: { access: { resource: "delivery", action: "assign" } } },
    async (request, reply) => {
      const org = request.org;
      const user = request.user;
      if (!org || !user) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }

      const parsed = assignBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "BAD_REQUEST",
          message: parsed.error.issues[0]?.message ?? "Invalid assignment payload",
        });
      }

      try {
        const result = await assignDriverToDelivery(fastify.prisma, {
          deliveryId: request.params.id,
          organizationId: org.id,
          actorUserId: user.sub,
          actorRole: org.role,
          driverUserId: parsed.data.driverUserId,
        });
        return reply.code(200).send(result);
      } catch (err) {
        return handleDomainError(err, reply);
      }
    },
  );

  // ---------- GET CURRENT ASSIGNMENT (GET /:id/assignment) ----------
  fastify.get<{ Params: { id: string } }>(
    "/:id/assignment",
    { config: { access: { resource: "delivery", action: "read" } } },
    async (request, reply) => {
      const org = request.org;
      const user = request.user;
      if (!org || !user) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }

      const delivery = await fastify.prisma.delivery.findFirst({
        where: { id: request.params.id, organizationId: org.id },
        select: { id: true, customerId: true },
      });

      if (!delivery) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Delivery not found" });
      }

      if (org.role === MembershipRole.CUSTOMER && fastify.prisma.customerProfile) {
        const resolvedUserId = await resolveDbUserId(fastify.prisma, user.sub);
        const customerProfile = await fastify.prisma.customerProfile.findUnique({
          where: { userId_organizationId: { userId: resolvedUserId, organizationId: org.id } },
          select: { id: true },
        });
        if (!customerProfile || customerProfile.id !== delivery.customerId) {
          return reply.code(403).send({ error: "FORBIDDEN", message: "Cannot access another customer's delivery" });
        }
      }

      const assignment = await fastify.prisma.deliveryAssignment.findFirst({
        where: {
          deliveryId: delivery.id,
          status: { in: [AssignmentStatus.ACCEPTED, AssignmentStatus.OFFERED] },
        },
      });

      return reply.code(200).send({ assignment: assignment ?? null });
    },
  );

  // ---------- UNASSIGN DRIVER (DELETE /:id/assignment) ----------
  fastify.delete<{ Params: { id: string } }>(
    "/:id/assignment",
    { config: { access: { resource: "delivery", action: "assign" } } },
    async (request, reply) => {
      const org = request.org;
      const user = request.user;
      if (!org || !user) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }

      try {
        const result = await unassignDriverFromDelivery(fastify.prisma, {
          deliveryId: request.params.id,
          organizationId: org.id,
          actorUserId: user.sub,
          actorRole: org.role,
        });
        return reply.code(200).send(result);
      } catch (err) {
        return handleDomainError(err, reply);
      }
    },
  );
};
