import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { z } from "zod";
import {
  closeTrackingSession,
  getDeliveryTrackingForViewer,
  recordLocationSample,
  startTrackingSession,
  TrackingDomainError,
} from "./tracking.service.js";
import { emitTrackingLocationUpdate } from "../../realtime/tracking.socket.js";

const locationBodySchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).max(500).nullable().optional(),
  heading: z.number().min(0).max(360).nullable().optional(),
  speedMps: z.number().min(0).max(100).nullable().optional(),
  capturedAt: z.string().datetime({ message: "capturedAt deve ser ISO 8601 válido" }),
});

const closeBodySchema = z
  .object({
    reason: z.string().max(255).optional(),
  })
  .optional();

function handleTrackingError(err: unknown, reply: FastifyReply) {
  if (err instanceof TrackingDomainError) {
    return reply.code(err.statusCode).send({ error: err.code, message: err.message });
  }
  throw err;
}

export const trackingRoutes: FastifyPluginAsync = async (fastify) => {
  // ---------- START SESSION (POST /deliveries/:deliveryId/start) ----------
  fastify.post<{ Params: { deliveryId: string } }>(
    "/deliveries/:deliveryId/start",
    { config: { access: { resource: "tracking", action: "start" } } },
    async (request, reply) => {
      const org = request.org;
      const user = request.user;
      if (!org || !user) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }

      try {
        const session = await startTrackingSession(fastify.prisma, {
          deliveryId: request.params.deliveryId,
          organizationId: org.id,
          actorUserId: user.sub,
          actorRole: org.role,
        });
        return reply.code(201).send({ session });
      } catch (err) {
        return handleTrackingError(err, reply);
      }
    },
  );

  // ---------- SUBMIT GPS SAMPLE (POST /sessions/:sessionId/locations) ----------
  fastify.post<{ Params: { sessionId: string } }>(
    "/sessions/:sessionId/locations",
    { config: { access: { resource: "tracking", action: "write" } } },
    async (request, reply) => {
      const org = request.org;
      const user = request.user;
      if (!org || !user) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }

      const parsed = locationBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "BAD_REQUEST",
          message: parsed.error.issues[0]?.message ?? "Invalid GPS sample payload",
        });
      }

      try {
        const result = await recordLocationSample(fastify.prisma, {
          sessionId: request.params.sessionId,
          organizationId: org.id,
          actorUserId: user.sub,
          actorRole: org.role,
          latitude: parsed.data.latitude,
          longitude: parsed.data.longitude,
          accuracyM: parsed.data.accuracyM ?? null,
          heading: parsed.data.heading ?? null,
          speedMps: parsed.data.speedMps ?? null,
          capturedAt: new Date(parsed.data.capturedAt),
        });
        emitTrackingLocationUpdate(org.id, result.session.deliveryId, result.sample);
        // Avoid logging raw coordinates; return minimal confirmation
        return reply.code(201).send({
          sampleId: result.sample.id,
          receivedAt: result.sample.receivedAt,
          sessionId: result.session.id,
          expiresAt: result.session.expiresAt,
        });
      } catch (err) {
        return handleTrackingError(err, reply);
      }
    },
  );

  // ---------- QUERY DELIVERY TRACKING (GET /deliveries/:deliveryId) ----------
  fastify.get<{ Params: { deliveryId: string } }>(
    "/deliveries/:deliveryId",
    { config: { access: { resource: "tracking", action: "read" } } },
    async (request, reply) => {
      const org = request.org;
      const user = request.user;
      if (!org || !user) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }

      try {
        const tracking = await getDeliveryTrackingForViewer(fastify.prisma, {
          deliveryId: request.params.deliveryId,
          organizationId: org.id,
          actorUserId: user.sub,
          actorRole: org.role,
        });
        return reply.code(200).send(tracking);
      } catch (err) {
        return handleTrackingError(err, reply);
      }
    },
  );

  // ---------- CLOSE SESSION (POST /sessions/:sessionId/close) ----------
  fastify.post<{ Params: { sessionId: string } }>(
    "/sessions/:sessionId/close",
    { config: { access: { resource: "tracking", action: "close" } } },
    async (request, reply) => {
      const org = request.org;
      const user = request.user;
      if (!org || !user) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing auth or org context" });
      }

      const parsed = closeBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "BAD_REQUEST", message: "Invalid close payload" });
      }

      try {
        const session = await closeTrackingSession(fastify.prisma, {
          sessionId: request.params.sessionId,
          organizationId: org.id,
          actorUserId: user.sub,
          actorRole: org.role,
          reason: parsed.data?.reason,
        });
        return reply.code(200).send({ session });
      } catch (err) {
        return handleTrackingError(err, reply);
      }
    },
  );
};
