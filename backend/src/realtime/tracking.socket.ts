import type { Server as HttpServer } from "node:http";
import { Server as SocketIOServer, type Socket } from "socket.io";
import { AssignmentStatus, DeliveryStatus, MembershipRole, MembershipStatus, PrismaClient } from "@prisma/client";
import type { JWTPayload } from "jose";
import { extractUserClaims } from "../plugins/oidc.js";
import { recordLocationSample, TrackingDomainError } from "../modules/tracking/tracking.service.js";
import { assertChatParticipant, ChatDomainError } from "../modules/chat/chat.service.js";

export interface TrackingSocketOptions {
  prisma: PrismaClient;
  verifyIdToken: (token: string) => Promise<JWTPayload>;
  corsOrigin?: string;
}

export function buildTrackingRoomName(organizationId: string, deliveryId: string): string {
  return `org:${organizationId}:delivery:${deliveryId}`;
}

async function authorizeDeliveryRoomAccess(
  prisma: PrismaClient,
  params: { deliveryId: string; organizationId: string; userId: string; role: MembershipRole },
): Promise<{ allowed: boolean; reason?: string }> {
  const delivery = await prisma.delivery.findFirst({
    where: { id: params.deliveryId, organizationId: params.organizationId },
    select: { id: true, customerId: true, status: true },
  });

  if (!delivery) {
    return { allowed: false, reason: "Delivery not found in organization" };
  }

  if (
    delivery.status === DeliveryStatus.DELIVERED ||
    delivery.status === DeliveryStatus.CANCELLED ||
    delivery.status === DeliveryStatus.DELIVERY_FAILED
  ) {
    return { allowed: false, reason: `Delivery is in terminal status ${delivery.status}` };
  }

  if (params.role === MembershipRole.CUSTOMER) {
    const cust = await prisma.customerProfile.findUnique({
      where: { userId_organizationId: { userId: params.userId, organizationId: params.organizationId } },
      select: { id: true },
    });
    if (!cust || cust.id !== delivery.customerId) {
      return { allowed: false, reason: "Customer does not own this delivery" };
    }
    return { allowed: true };
  }

  if (params.role === MembershipRole.DRIVER) {
    const drv = await prisma.driverProfile.findUnique({
      where: { userId_organizationId: { userId: params.userId, organizationId: params.organizationId } },
      select: { id: true, isApproved: true },
    });
    if (!drv || !drv.isApproved) {
      return { allowed: false, reason: "Driver not approved" };
    }
    const asg = await prisma.deliveryAssignment.findFirst({
      where: { deliveryId: delivery.id, driverId: drv.id, status: AssignmentStatus.ACCEPTED },
      select: { id: true },
    });
    if (!asg) {
      return { allowed: false, reason: "Driver not assigned to this delivery" };
    }
    return { allowed: true };
  }

  // OWNER, ADMIN, DISPATCHER within the same organization
  return { allowed: true };
}

let activeIo: SocketIOServer | null = null;

export function buildChatRoomName(organizationId: string, deliveryId: string) {
  return `org:${organizationId}:delivery:${deliveryId}:chat`;
}

export function emitChatMessage(
  organizationId: string,
  deliveryId: string,
  message: {
    id: string;
    deliveryId: string;
    senderUserId: string;
    senderRole: MembershipRole;
    content: string;
    createdAt: Date;
  },
) {
  if (!activeIo) return;
  activeIo.to(buildChatRoomName(organizationId, deliveryId)).emit("chat:message", message);
}

export function emitTrackingLocationUpdate(
  organizationId: string,
  deliveryId: string,
  sample: {
    latitude: unknown;
    longitude: unknown;
    accuracyM: number | null;
    heading: number | null;
    speedMps: number | null;
    capturedAt: Date;
    receivedAt: Date;
  },
) {
  if (!activeIo) return;
  const room = buildTrackingRoomName(organizationId, deliveryId);
  activeIo.to(room).emit("tracking:update", {
    deliveryId,
    latitude: Number(sample.latitude),
    longitude: Number(sample.longitude),
    accuracyM: sample.accuracyM,
    heading: sample.heading,
    speedMps: sample.speedMps,
    capturedAt: sample.capturedAt,
    receivedAt: sample.receivedAt,
  });
}

export function attachTrackingSocket(
  httpServer: HttpServer,
  options: TrackingSocketOptions,
): SocketIOServer {
  const { prisma, verifyIdToken, corsOrigin } = options;

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: corsOrigin ? corsOrigin.split(",") : true,
      credentials: true,
    },
  });
  activeIo = io;

  // Authentication & active membership middleware
  io.use(async (socket: Socket, next) => {
    try {
      const authToken =
        (typeof socket.handshake.auth?.token === "string" ? socket.handshake.auth.token : null) ??
        (typeof socket.handshake.headers?.authorization === "string" &&
        socket.handshake.headers.authorization.startsWith("Bearer ")
          ? socket.handshake.headers.authorization.substring("Bearer ".length).trim()
          : null);

      if (!authToken) {
        return next(new Error("UNAUTHORIZED: Missing token"));
      }

      const payload = await verifyIdToken(authToken);
      const user = extractUserClaims(payload);
      if (!user.sub) {
        return next(new Error("UNAUTHORIZED: Missing subject claim"));
      }

      const resolvedUser = user.sub.startsWith("own:")
        ? await prisma.user.findUnique({
            where: { oidcSubject: user.sub },
            select: { id: true },
          })
        : null;
      const membershipUserId = resolvedUser?.id ?? user.sub;

      const membership = user.orgClaim
        ? await prisma.membership.findUnique({
            where: {
              userId_organizationId: {
                userId: membershipUserId,
                organizationId: user.orgClaim,
              },
            },
            select: { organizationId: true, role: true, status: true },
          })
        : await prisma.membership.findFirst({
            where: {
              userId: membershipUserId,
              status: MembershipStatus.ACTIVE,
            },
            select: { organizationId: true, role: true, status: true },
          });

      if (!membership || (membership.status && membership.status !== MembershipStatus.ACTIVE)) {
        return next(new Error("FORBIDDEN: No active organization membership"));
      }

      socket.data.user = user;
      socket.data.org = { id: membership.organizationId, role: membership.role, userId: membershipUserId };
      return next();
    } catch {
      return next(new Error("UNAUTHORIZED: Invalid token"));
    }
  });

  io.on("connection", (socket: Socket) => {
    // Server-controlled room subscription — never trust client-provided room names
    socket.on(
      "tracking:subscribe",
      async (
        payload: { deliveryId?: string },
        ack?: (res: { ok: boolean; room?: string; error?: string }) => void,
      ) => {
        const deliveryId = typeof payload?.deliveryId === "string" ? payload.deliveryId : "";
        const org = socket.data.org as { id: string; role: MembershipRole } | undefined;
        const user = socket.data.user as { sub: string } | undefined;

        if (!deliveryId || !org || !user) {
          ack?.({ ok: false, error: "INVALID_REQUEST" });
          return;
        }

        const authz = await authorizeDeliveryRoomAccess(prisma, {
          deliveryId,
          organizationId: org.id,
          userId: (org as { userId?: string }).userId ?? user.sub,
          role: org.role,
        });

        if (!authz.allowed) {
          ack?.({ ok: false, error: authz.reason ?? "FORBIDDEN" });
          return;
        }

        const room = buildTrackingRoomName(org.id, deliveryId);
        await socket.join(room);
        ack?.({ ok: true, room });
      },
    );

    socket.on(
      "chat:subscribe",
      async (
        payload: { deliveryId?: string },
        ack?: (res: { ok: boolean; room?: string; error?: string }) => void,
      ) => {
        const deliveryId = payload?.deliveryId;
        const org = socket.data.org as { id: string; role: MembershipRole } | undefined;
        const user = socket.data.user as { sub: string } | undefined;

        if (!deliveryId || !org || !user) {
          ack?.({ ok: false, error: "INVALID_REQUEST" });
          return;
        }

        try {
          await assertChatParticipant(prisma, {
            deliveryId,
            organizationId: org.id,
            userId: user.sub,
            role: org.role,
          });
          const room = buildChatRoomName(org.id, deliveryId);
          await socket.join(room);
          ack?.({ ok: true, room });
        } catch (err) {
          const msg = err instanceof ChatDomainError ? err.code : "FORBIDDEN";
          ack?.({ ok: false, error: msg });
        }
      },
    );

    socket.on("chat:unsubscribe", async (payload: { deliveryId?: string }) => {
      const deliveryId = payload?.deliveryId;
      const org = socket.data.org as { id: string; role: MembershipRole } | undefined;
      if (!deliveryId || !org) return;
      await socket.leave(buildChatRoomName(org.id, deliveryId));
    });

    // Driver publishes location over socket; validated identically to HTTP endpoint
    socket.on(
      "tracking:location",
      async (
        payload: {
          sessionId?: string;
          latitude?: number;
          longitude?: number;
          accuracyM?: number | null;
          heading?: number | null;
          speedMps?: number | null;
          capturedAt?: string;
        },
        ack?: (res: { ok: boolean; sampleId?: string; error?: string }) => void,
      ) => {
        const org = socket.data.org as { id: string; role: MembershipRole } | undefined;
        const user = socket.data.user as { sub: string } | undefined;

        if (!org || !user || !payload?.sessionId || payload.latitude == null || payload.longitude == null || !payload.capturedAt) {
          ack?.({ ok: false, error: "BAD_REQUEST" });
          return;
        }

        try {
          const { sample, session } = await recordLocationSample(prisma, {
            sessionId: payload.sessionId,
            organizationId: org.id,
            actorUserId: user.sub,
            actorRole: org.role,
            latitude: payload.latitude,
            longitude: payload.longitude,
            accuracyM: payload.accuracyM ?? null,
            heading: payload.heading ?? null,
            speedMps: payload.speedMps ?? null,
            capturedAt: new Date(payload.capturedAt),
          });

          const room = buildTrackingRoomName(org.id, session.deliveryId);
          io.to(room).emit("tracking:update", {
            deliveryId: session.deliveryId,
            latitude: Number(sample.latitude),
            longitude: Number(sample.longitude),
            accuracyM: sample.accuracyM,
            heading: sample.heading,
            speedMps: sample.speedMps,
            capturedAt: sample.capturedAt,
            receivedAt: sample.receivedAt,
          });

          ack?.({ ok: true, sampleId: sample.id });
        } catch (err) {
          const msg = err instanceof TrackingDomainError ? err.code : "INTERNAL_ERROR";
          ack?.({ ok: false, error: msg });
        }
      },
    );
  });

  return io;
}

export function emitTrackingClosed(
  io: SocketIOServer,
  organizationId: string,
  deliveryId: string,
  reason: string,
) {
  const room = buildTrackingRoomName(organizationId, deliveryId);
  io.to(room).emit("tracking:closed", { deliveryId, reason });
  io.in(room).socketsLeave(room);
}
