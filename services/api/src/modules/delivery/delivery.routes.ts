// Delivery routes – protected CRUD endpoints
// ---------------------------------------------------------------
// Each route declares its required permission via route `config.access`.
// The global ACL plugin reads this config in its preHandler hook.
//
// Handlers perform Prisma queries scoped by the organisation
// resolved in `orgContextPlugin`.
// ---------------------------------------------------------------

import type { FastifyPluginAsync } from "fastify";
import crypto from "node:crypto";

/** Generate a random alphanumeric tracking code (12 chars). */
function generateTrackingCode(): string {
  return crypto.randomBytes(6).toString("hex").toUpperCase();
}

/** Generate a 6-digit numeric security PIN. */
function generateSecurityPin(): string {
  const num = crypto.randomInt(0, 1_000_000);
  return num.toString().padStart(6, "0");
}

const deliveryPublicSelect = {
  id: true,
  organizationId: true,
  customerId: true,
  trackingCode: true,
  status: true,
  vehicleType: true,
  pickupAddress: true,
  pickupLatitude: true,
  pickupLongitude: true,
  dropoffAddress: true,
  dropoffLatitude: true,
  dropoffLongitude: true,
  // securityPin intentionally excluded
  packageDetails: true,
  estimatedMinutes: true,
  createdAt: true,
  readyAt: true,
  dispatchedAt: true,
  inTransitAt: true,
  deliveredAt: true,
  cancelledAt: true,
  updatedAt: true,
} as const;

export const deliveryRoutes: FastifyPluginAsync = async (fastify) => {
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
};
