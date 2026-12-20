import {
  AssignmentStatus,
  DeliveryStatus,
  MembershipRole,
  Prisma,
  PrismaClient,
  TrackingSessionStatus,
} from "@prisma/client";

export const DEFAULT_SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const MIN_SAMPLE_INTERVAL_MS = 2_000; // 2 seconds between samples
export const MAX_PAST_DRIFT_MS = 5 * 60 * 1000; // 5 minutes max age
export const MAX_FUTURE_DRIFT_MS = 30 * 1000; // 30 seconds max future skew
export const STALE_LOCATION_THRESHOLD_MS = 2 * 60 * 1000; // 2 minutes

export class TrackingDomainError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "TrackingDomainError";
  }
}

export interface StartTrackingSessionInput {
  deliveryId: string;
  organizationId: string;
  actorUserId: string;
  actorRole: MembershipRole;
  ttlMs?: number;
}

export interface RecordLocationSampleInput {
  sessionId: string;
  organizationId: string;
  actorUserId: string;
  actorRole: MembershipRole;
  latitude: number;
  longitude: number;
  accuracyM?: number | null;
  heading?: number | null;
  speedMps?: number | null;
  capturedAt: Date;
  ttlMs?: number;
}

export interface GetTrackingInput {
  deliveryId: string;
  organizationId: string;
  actorUserId: string;
  actorRole: MembershipRole;
}

export interface CloseTrackingSessionInput {
  sessionId: string;
  organizationId: string;
  actorUserId: string;
  actorRole: MembershipRole;
  reason?: string;
}

type PrismaTx = Prisma.TransactionClient | PrismaClient;

/**
 * Closes all ACTIVE tracking sessions for a delivery inside an existing transaction.
 * Used by delivery lifecycle transitions and driver assignment changes.
 */
export async function closeTrackingSessionsForDelivery(
  tx: PrismaTx,
  params: { deliveryId: string; organizationId: string; reason: string; now?: Date },
): Promise<number> {
  if (!("trackingSession" in tx) || !tx.trackingSession) {
    return 0;
  }
  const now = params.now ?? new Date();
  const res = await tx.trackingSession.updateMany({
    where: {
      deliveryId: params.deliveryId,
      organizationId: params.organizationId,
      status: TrackingSessionStatus.ACTIVE,
    },
    data: {
      status: TrackingSessionStatus.CLOSED,
      closedAt: now,
      closeReason: params.reason,
    },
  });
  return res.count;
}

/**
 * Starts a tracking session for an IN_TRANSIT delivery.
 * Only an approved DRIVER with an ACCEPTED assignment on the delivery can start it.
 */
export async function startTrackingSession(
  prisma: PrismaClient,
  input: StartTrackingSessionInput,
) {
  const { deliveryId, organizationId, actorUserId, actorRole, ttlMs = DEFAULT_SESSION_TTL_MS } = input;

  if (actorRole !== MembershipRole.DRIVER) {
    throw new TrackingDomainError(403, "FORBIDDEN", "Only an assigned DRIVER can start a tracking session");
  }

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const delivery = await tx.delivery.findFirst({
      where: { id: deliveryId, organizationId },
      select: { id: true, status: true, organizationId: true },
    });

    if (!delivery) {
      throw new TrackingDomainError(404, "NOT_FOUND", "Delivery not found");
    }

    if (delivery.status !== DeliveryStatus.IN_TRANSIT) {
      throw new TrackingDomainError(
        400,
        "INVALID_STATE",
        `Tracking can only start when delivery is IN_TRANSIT (current: ${delivery.status})`,
      );
    }

    const resolvedActorId = actorUserId.startsWith("own:")
      ? (await tx.user.findUnique({ where: { oidcSubject: actorUserId }, select: { id: true } }))?.id ?? actorUserId
      : actorUserId;
    const driverProfile = await tx.driverProfile.findUnique({
      where: { userId_organizationId: { userId: resolvedActorId, organizationId } },
      select: { id: true, isApproved: true },
    });

    if (!driverProfile || !driverProfile.isApproved) {
      throw new TrackingDomainError(403, "FORBIDDEN", "Driver profile is not active or approved");
    }

    const assignment = await tx.deliveryAssignment.findFirst({
      where: {
        deliveryId,
        driverId: driverProfile.id,
        status: AssignmentStatus.ACCEPTED,
      },
      select: { id: true },
    });

    if (!assignment) {
      throw new TrackingDomainError(403, "FORBIDDEN", "Driver is not assigned to this delivery");
    }

    // Expire any stale ACTIVE sessions for this delivery before checking for active conflicts
    await tx.trackingSession.updateMany({
      where: {
        deliveryId,
        organizationId,
        status: TrackingSessionStatus.ACTIVE,
        expiresAt: { lte: now },
      },
      data: {
        status: TrackingSessionStatus.EXPIRED,
        closedAt: now,
        closeReason: "Session expired due to inactivity",
      },
    });

    const existingActive = await tx.trackingSession.findFirst({
      where: {
        deliveryId,
        organizationId,
        status: TrackingSessionStatus.ACTIVE,
      },
      select: { id: true },
    });

    if (existingActive) {
      throw new TrackingDomainError(
        409,
        "CONFLICT",
        "An active tracking session already exists for this delivery",
      );
    }

    const session = await tx.trackingSession.create({
      data: {
        organizationId,
        deliveryId,
        driverId: driverProfile.id,
        status: TrackingSessionStatus.ACTIVE,
        startedAt: now,
        expiresAt: new Date(now.getTime() + ttlMs),
      },
    });

    return session;
  });
}

/**
 * Records a validated GPS LocationSample for an active tracking session.
 * Enforces coordinate bounds, timestamp drift limits, driver ownership,
 * duplicate suppression, and minimum sample interval rate limiting.
 */
export async function recordLocationSample(
  prisma: PrismaClient,
  input: RecordLocationSampleInput,
) {
  const {
    sessionId,
    organizationId,
    actorUserId,
    actorRole,
    latitude,
    longitude,
    accuracyM = null,
    heading = null,
    speedMps = null,
    capturedAt,
    ttlMs = DEFAULT_SESSION_TTL_MS,
  } = input;

  if (actorRole !== MembershipRole.DRIVER) {
    throw new TrackingDomainError(403, "FORBIDDEN", "Only an assigned DRIVER can submit GPS samples");
  }

  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new TrackingDomainError(400, "INVALID_COORDINATES", "Coordinates out of valid bounds");
  }

  const now = new Date();
  const driftMs = capturedAt.getTime() - now.getTime();
  if (driftMs > MAX_FUTURE_DRIFT_MS) {
    throw new TrackingDomainError(400, "INVALID_TIMESTAMP", "Sample capturedAt cannot be in the future");
  }
  if (now.getTime() - capturedAt.getTime() > MAX_PAST_DRIFT_MS) {
    throw new TrackingDomainError(400, "INVALID_TIMESTAMP", "Sample capturedAt is too old");
  }

  // Pre-check expiration outside rollbackable transaction so EXPIRED status persists
  const preSession = await prisma.trackingSession.findFirst({
    where: { id: sessionId, organizationId },
    select: { id: true, status: true, expiresAt: true },
  });

  if (!preSession) {
    throw new TrackingDomainError(404, "NOT_FOUND", "Tracking session not found");
  }

  if (preSession.status === TrackingSessionStatus.ACTIVE && preSession.expiresAt <= now) {
    await prisma.trackingSession.updateMany({
      where: { id: sessionId, organizationId, status: TrackingSessionStatus.ACTIVE },
      data: {
        status: TrackingSessionStatus.EXPIRED,
        closedAt: now,
        closeReason: "Session expired due to inactivity",
      },
    });
    throw new TrackingDomainError(409, "SESSION_EXPIRED", "Tracking session has expired");
  }

  return prisma.$transaction(async (tx) => {
    const session = await tx.trackingSession.findFirst({
      where: { id: sessionId, organizationId },
    });

    if (!session) {
      throw new TrackingDomainError(404, "NOT_FOUND", "Tracking session not found");
    }

    if (session.status !== TrackingSessionStatus.ACTIVE) {
      throw new TrackingDomainError(
        409,
        "SESSION_CLOSED",
        `Tracking session is not active (status: ${session.status})`,
      );
    }

    const resolvedActorId = actorUserId.startsWith("own:")
      ? (await tx.user.findUnique({ where: { oidcSubject: actorUserId }, select: { id: true } }))?.id ?? actorUserId
      : actorUserId;
    const driverProfile = await tx.driverProfile.findUnique({
      where: { userId_organizationId: { userId: resolvedActorId, organizationId } },
      select: { id: true, isApproved: true },
    });

    if (!driverProfile || !driverProfile.isApproved || session.driverId !== driverProfile.id) {
      throw new TrackingDomainError(403, "FORBIDDEN", "Driver is not authorized for this tracking session");
    }

    const delivery = await tx.delivery.findFirst({
      where: { id: session.deliveryId, organizationId },
      select: { id: true, status: true },
    });

    if (!delivery || delivery.status !== DeliveryStatus.IN_TRANSIT) {
      throw new TrackingDomainError(409, "INVALID_STATE", "Delivery is not IN_TRANSIT");
    }

    const assignment = await tx.deliveryAssignment.findFirst({
      where: {
        deliveryId: session.deliveryId,
        driverId: driverProfile.id,
        status: AssignmentStatus.ACCEPTED,
      },
      select: { id: true },
    });

    if (!assignment) {
      throw new TrackingDomainError(403, "FORBIDDEN", "Driver assignment is no longer active");
    }

    const lastSample = await tx.locationSample.findFirst({
      where: { sessionId },
      orderBy: { receivedAt: "desc" },
    });

    if (lastSample) {
      const sameTime = lastSample.capturedAt.getTime() === capturedAt.getTime();
      const sameLat = Number(lastSample.latitude) === latitude;
      const sameLng = Number(lastSample.longitude) === longitude;
      if (sameTime && sameLat && sameLng) {
        throw new TrackingDomainError(409, "DUPLICATE_SAMPLE", "Duplicate location sample");
      }

      if (now.getTime() - lastSample.receivedAt.getTime() < MIN_SAMPLE_INTERVAL_MS) {
        throw new TrackingDomainError(429, "RATE_LIMITED", "Location updates are too frequent");
      }
    }

    const sample = await tx.locationSample.create({
      data: {
        sessionId,
        deliveryId: session.deliveryId,
        driverId: driverProfile.id,
        latitude,
        longitude,
        accuracyM,
        heading,
        speedMps,
        capturedAt,
        receivedAt: now,
      },
    });

    const updatedSession = await tx.trackingSession.update({
      where: { id: sessionId },
      data: {
        lastLocationAt: now,
        expiresAt: new Date(now.getTime() + ttlMs),
      },
    });

    return { sample, session: updatedSession };
  });
}

/**
 * Returns the current tracking state and latest valid location for a delivery.
 * Enforces strict tenant, role, and customer ownership checks.
 * Closed/expired sessions never expose real-time coordinates.
 */
export async function getDeliveryTrackingForViewer(
  prisma: PrismaClient,
  input: GetTrackingInput,
) {
  const { deliveryId, organizationId, actorUserId, actorRole } = input;
  const now = new Date();

  const delivery = await prisma.delivery.findFirst({
    where: { id: deliveryId, organizationId },
    select: { id: true, customerId: true, status: true, organizationId: true },
  });

  if (!delivery) {
    throw new TrackingDomainError(404, "NOT_FOUND", "Delivery not found");
  }

  if (actorRole === MembershipRole.CUSTOMER) {
    const dbUser = await prisma.user.findUnique({
      where: { oidcSubject: actorUserId },
      select: { id: true },
    });
    const resolvedUserId = dbUser?.id ?? actorUserId;
    const customerProfile = await prisma.customerProfile.findUnique({
      where: { userId_organizationId: { userId: resolvedUserId, organizationId } },
      select: { id: true },
    });
    if (!customerProfile || customerProfile.id !== delivery.customerId) {
      throw new TrackingDomainError(403, "FORBIDDEN", "Cannot view tracking for another customer's delivery");
    }
  } else if (actorRole === MembershipRole.DRIVER) {
    const driverProfile = await prisma.driverProfile.findUnique({
      where: { userId_organizationId: { userId: actorUserId, organizationId } },
      select: { id: true },
    });
    const assignment = driverProfile
      ? await prisma.deliveryAssignment.findFirst({
          where: { deliveryId, driverId: driverProfile.id, status: AssignmentStatus.ACCEPTED },
          select: { id: true },
        })
      : null;
    if (!assignment) {
      throw new TrackingDomainError(403, "FORBIDDEN", "Driver is not assigned to this delivery");
    }
  }

  let session = await prisma.trackingSession.findFirst({
    where: { deliveryId, organizationId },
    orderBy: { startedAt: "desc" },
  });

  if (!session) {
    return {
      trackingStatus: "NONE" as const,
      deliveryStatus: delivery.status,
      lastLocation: null,
      lastUpdatedAt: null,
      isStale: false,
    };
  }

  if (session.status === TrackingSessionStatus.ACTIVE && session.expiresAt <= now) {
    await prisma.trackingSession.updateMany({
      where: { id: session.id, organizationId, status: TrackingSessionStatus.ACTIVE },
      data: {
        status: TrackingSessionStatus.EXPIRED,
        closedAt: now,
        closeReason: "Session expired due to inactivity",
      },
    });
    session = {
      ...session,
      status: TrackingSessionStatus.EXPIRED,
      closedAt: now,
      closeReason: "Session expired due to inactivity",
    };
  }

  if (session.status !== TrackingSessionStatus.ACTIVE) {
    return {
      trackingStatus: session.status,
      deliveryStatus: delivery.status,
      sessionId: session.id,
      lastLocation: null,
      lastUpdatedAt: session.lastLocationAt,
      closedAt: session.closedAt,
      closeReason: session.closeReason,
      isStale: false,
    };
  }

  const latestSample = await prisma.locationSample.findFirst({
    where: { sessionId: session.id },
    orderBy: { receivedAt: "desc" },
  });

  const isStale =
    !latestSample ||
    now.getTime() - latestSample.receivedAt.getTime() > STALE_LOCATION_THRESHOLD_MS;

  return {
    trackingStatus: session.status,
    deliveryStatus: delivery.status,
    sessionId: session.id,
    lastLocation: latestSample
      ? {
          latitude: Number(latestSample.latitude),
          longitude: Number(latestSample.longitude),
          accuracyM: latestSample.accuracyM,
          heading: latestSample.heading,
          speedMps: latestSample.speedMps,
          capturedAt: latestSample.capturedAt,
          receivedAt: latestSample.receivedAt,
        }
      : null,
    lastUpdatedAt: session.lastLocationAt,
    isStale,
  };
}

/**
 * Closes an active tracking session (by assigned driver or admin/dispatcher/owner).
 */
export async function closeTrackingSession(
  prisma: PrismaClient,
  input: CloseTrackingSessionInput,
) {
  const { sessionId, organizationId, actorUserId, actorRole, reason = "Closed by user" } = input;
  const now = new Date();

  const session = await prisma.trackingSession.findFirst({
    where: { id: sessionId, organizationId },
  });

  if (!session) {
    throw new TrackingDomainError(404, "NOT_FOUND", "Tracking session not found");
  }

  if (actorRole === MembershipRole.CUSTOMER) {
    throw new TrackingDomainError(403, "FORBIDDEN", "Customers cannot close tracking sessions");
  }

  if (actorRole === MembershipRole.DRIVER) {
    const driverProfile = await prisma.driverProfile.findUnique({
      where: { userId_organizationId: { userId: actorUserId, organizationId } },
      select: { id: true },
    });
    if (!driverProfile || driverProfile.id !== session.driverId) {
      throw new TrackingDomainError(403, "FORBIDDEN", "Driver is not authorized to close this session");
    }
  }

  if (session.status !== TrackingSessionStatus.ACTIVE) {
    throw new TrackingDomainError(409, "CONFLICT", "Tracking session is already closed or expired");
  }

  const updated = await prisma.trackingSession.update({
    where: { id: sessionId },
    data: {
      status: TrackingSessionStatus.CLOSED,
      closedAt: now,
      closeReason: reason,
    },
  });

  return updated;
}
