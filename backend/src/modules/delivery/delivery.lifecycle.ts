import {
  AssignmentStatus,
  DeliveryStatus,
  MembershipRole,
  MembershipStatus,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import { closeTrackingSessionsForDelivery } from "../tracking/tracking.service.js";

export class DeliveryDomainError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "DeliveryDomainError";
  }
}

/** Public projection of Delivery — never exposes securityPin. */
export const deliveryPublicSelect = {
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

interface TransitionRule {
  allowedTo: Partial<Record<DeliveryStatus, MembershipRole[]>>;
}

const TRANSITION_MATRIX: Record<DeliveryStatus, TransitionRule> = {
  [DeliveryStatus.CREATED]: {
    allowedTo: {
      [DeliveryStatus.READY]: [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.DISPATCHER],
      [DeliveryStatus.CANCELLED]: [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.DISPATCHER],
    },
  },
  [DeliveryStatus.READY]: {
    allowedTo: {
      [DeliveryStatus.DISPATCHED]: [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.DISPATCHER],
      [DeliveryStatus.CANCELLED]: [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.DISPATCHER],
    },
  },
  [DeliveryStatus.DISPATCHED]: {
    allowedTo: {
      [DeliveryStatus.IN_TRANSIT]: [
        MembershipRole.OWNER,
        MembershipRole.ADMIN,
        MembershipRole.DISPATCHER,
        MembershipRole.DRIVER,
      ],
      [DeliveryStatus.DELIVERY_FAILED]: [
        MembershipRole.OWNER,
        MembershipRole.ADMIN,
        MembershipRole.DISPATCHER,
        MembershipRole.DRIVER,
      ],
      [DeliveryStatus.CANCELLED]: [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.DISPATCHER],
    },
  },
  [DeliveryStatus.IN_TRANSIT]: {
    allowedTo: {
      [DeliveryStatus.DELIVERED]: [
        MembershipRole.OWNER,
        MembershipRole.ADMIN,
        MembershipRole.DISPATCHER,
        MembershipRole.DRIVER,
      ],
      [DeliveryStatus.DELIVERY_FAILED]: [
        MembershipRole.OWNER,
        MembershipRole.ADMIN,
        MembershipRole.DISPATCHER,
        MembershipRole.DRIVER,
      ],
      [DeliveryStatus.CANCELLED]: [MembershipRole.OWNER, MembershipRole.ADMIN],
    },
  },
  [DeliveryStatus.DELIVERED]: { allowedTo: {} },
  [DeliveryStatus.CANCELLED]: { allowedTo: {} },
  [DeliveryStatus.DELIVERY_FAILED]: { allowedTo: {} },
};

const TERMINAL_STATUSES = new Set<DeliveryStatus>([
  DeliveryStatus.DELIVERED,
  DeliveryStatus.CANCELLED,
  DeliveryStatus.DELIVERY_FAILED,
]);

export interface TransitionDeliveryInput {
  deliveryId: string;
  organizationId: string;
  actorUserId: string;
  actorRole: MembershipRole;
  targetStatus: DeliveryStatus;
  reason?: string;
  securityPin?: string;
  latitude?: number;
  longitude?: number;
}

export interface AssignDriverInput {
  deliveryId: string;
  organizationId: string;
  actorUserId: string;
  actorRole: MembershipRole;
  driverUserId: string;
}

function buildStatusTimestampPatch(targetStatus: DeliveryStatus, now: Date): Record<string, Date> {
  switch (targetStatus) {
    case DeliveryStatus.READY:
      return { readyAt: now };
    case DeliveryStatus.DISPATCHED:
      return { dispatchedAt: now };
    case DeliveryStatus.IN_TRANSIT:
      return { inTransitAt: now };
    case DeliveryStatus.DELIVERED:
      return { deliveredAt: now };
    case DeliveryStatus.CANCELLED:
      return { cancelledAt: now };
    default:
      return {};
  }
}

/**
 * Transitions a delivery status atomically, enforcing the state machine,
 * role permissions, driver assignment ownership, and optimistic concurrency.
 */
export async function transitionDeliveryStatus(
  prisma: PrismaClient,
  input: TransitionDeliveryInput,
) {
  const {
    deliveryId,
    organizationId,
    actorUserId,
    actorRole,
    targetStatus,
    reason,
    securityPin,
    latitude,
    longitude,
  } = input;

  return prisma.$transaction(async (tx) => {
    const delivery = await tx.delivery.findFirst({
      where: { id: deliveryId, organizationId },
    });

    if (!delivery) {
      throw new DeliveryDomainError(404, "NOT_FOUND", "Delivery not found");
    }

    const currentStatus = delivery.status as DeliveryStatus;
    if (currentStatus === targetStatus) {
      if (actorRole === MembershipRole.DRIVER) {
        const driverProfile = await tx.driverProfile.findUnique({
          where: { userId_organizationId: { userId: actorUserId, organizationId } },
        });
        if (!driverProfile) {
          throw new DeliveryDomainError(403, "FORBIDDEN", "Driver profile not found");
        }
        const assignment = await tx.deliveryAssignment.findFirst({
          where: { deliveryId: delivery.id, driverId: driverProfile.id, status: AssignmentStatus.ACCEPTED },
        });
        if (!assignment) {
          throw new DeliveryDomainError(403, "FORBIDDEN", "You are not assigned to this delivery");
        }
      }
      return { delivery, event: null, idempotent: true };
    }

    const rule = TRANSITION_MATRIX[currentStatus];
    const allowedRoles = rule?.allowedTo[targetStatus];

    if (!allowedRoles) {
      throw new DeliveryDomainError(
        400,
        "INVALID_TRANSITION",
        `Transition from ${currentStatus} to ${targetStatus} is not allowed`,
      );
    }

    if (!allowedRoles.includes(actorRole)) {
      throw new DeliveryDomainError(
        403,
        "FORBIDDEN",
        `Role ${actorRole} is not permitted to transition delivery to ${targetStatus}`,
      );
    }

    // If a DRIVER is performing the transition, verify they are actively assigned to this delivery
    const resolvedActorId = actorUserId.startsWith("own:")
      ? (await tx.user.findUnique({ where: { oidcSubject: actorUserId }, select: { id: true } }))?.id ?? actorUserId
      : actorUserId;

    if (actorRole === MembershipRole.DRIVER) {
      const driverProfile = await tx.driverProfile.findUnique({
        where: {
          userId_organizationId: {
            userId: resolvedActorId,
            organizationId,
          },
        },
        select: { id: true, isApproved: true },
      });

      if (!driverProfile || !driverProfile.isApproved) {
        throw new DeliveryDomainError(403, "FORBIDDEN", "Driver profile is not active or approved in this organization");
      }

      const activeAssignment = await tx.deliveryAssignment.findFirst({
        where: {
          deliveryId,
          driverId: driverProfile.id,
          status: AssignmentStatus.ACCEPTED,
        },
        select: { id: true },
      });

      if (!activeAssignment) {
        throw new DeliveryDomainError(403, "FORBIDDEN", "Driver is not assigned to this delivery");
      }
    }

    // Optional PIN check if provided on DELIVERED
    if (targetStatus === DeliveryStatus.DELIVERED && securityPin !== undefined) {
      if (delivery.securityPin !== securityPin) {
        throw new DeliveryDomainError(400, "INVALID_PIN", "Provided security PIN does not match");
      }
    }

    const now = new Date();
    const updateResult = await tx.delivery.updateMany({
      where: {
        id: deliveryId,
        organizationId,
        status: currentStatus, // Optimistic concurrency guard
      },
      data: {
        status: targetStatus,
        ...buildStatusTimestampPatch(targetStatus, now),
      },
    });

    if (updateResult.count === 0) {
      throw new DeliveryDomainError(
        409,
        "CONFLICT",
        "Delivery state changed concurrently; please retry",
      );
    }

    const resolvedActor = actorUserId.startsWith("own:")
      ? (await tx.user.findUnique({ where: { oidcSubject: actorUserId }, select: { id: true } }))?.id ?? actorUserId
      : actorUserId;

    const event = await tx.deliveryEvent.create({
      data: {
        deliveryId,
        actorUserId: resolvedActor,
        actorRole,
        fromStatus: currentStatus,
        toStatus: targetStatus,
        reason: reason ?? null,
        latitude: latitude ?? null,
        longitude: longitude ?? null,
        metadata: {},
      },
    });

    if (TERMINAL_STATUSES.has(targetStatus)) {
      await closeTrackingSessionsForDelivery(tx, {
        deliveryId,
        organizationId,
        reason: `Delivery transitioned to ${targetStatus}`,
        now,
      });
    }

    const updatedDelivery = await tx.delivery.findFirst({
      where: { id: deliveryId, organizationId },
      select: deliveryPublicSelect,
    });

    return { delivery: updatedDelivery, event };
  });
}

/**
 * Assigns an approved DRIVER from the same organization to a delivery atomically.
 * Cancels any previous active assignment and records a DeliveryEvent.
 */
export async function assignDriverToDelivery(
  prisma: PrismaClient,
  input: AssignDriverInput,
) {
  const { deliveryId, organizationId, actorUserId, actorRole, driverUserId } = input;

  if (
    actorRole !== MembershipRole.OWNER &&
    actorRole !== MembershipRole.ADMIN &&
    actorRole !== MembershipRole.DISPATCHER
  ) {
    throw new DeliveryDomainError(403, "FORBIDDEN", "Insufficient permissions to assign driver");
  }

  return prisma.$transaction(async (tx) => {
    const delivery = await tx.delivery.findFirst({
      where: { id: deliveryId, organizationId },
      select: { id: true, status: true, organizationId: true },
    });

    if (!delivery) {
      throw new DeliveryDomainError(404, "NOT_FOUND", "Delivery not found");
    }

    if (TERMINAL_STATUSES.has(delivery.status as DeliveryStatus)) {
      throw new DeliveryDomainError(
        409,
        "CONFLICT",
        `Cannot assign driver when delivery is in ${delivery.status} state`,
      );
    }

    // Verify driver membership in the same organization
    const driverMembership = await tx.membership.findUnique({
      where: {
        userId_organizationId: {
          userId: driverUserId,
          organizationId,
        },
      },
      select: { role: true, status: true },
    });

    if (
      !driverMembership ||
      driverMembership.status !== MembershipStatus.ACTIVE ||
      driverMembership.role !== MembershipRole.DRIVER
    ) {
      throw new DeliveryDomainError(
        400,
        "INVALID_DRIVER",
        "Target user does not have an active DRIVER membership in this organization",
      );
    }

    const driverProfile = await tx.driverProfile.findUnique({
      where: {
        userId_organizationId: {
          userId: driverUserId,
          organizationId,
        },
      },
      select: { id: true, userId: true, organizationId: true, isApproved: true, vehicleType: true },
    });

    if (!driverProfile || !driverProfile.isApproved) {
      throw new DeliveryDomainError(
        400,
        "INVALID_DRIVER",
        "Driver profile not found or not approved in this organization",
      );
    }

    const now = new Date();

    // Cancel any existing active/offered assignments on this delivery
    await tx.deliveryAssignment.updateMany({
      where: {
        deliveryId,
        status: { in: [AssignmentStatus.OFFERED, AssignmentStatus.ACCEPTED] },
      },
      data: {
        status: AssignmentStatus.CANCELLED,
        respondedAt: now,
      },
    });

    // Close any active tracking session belonging to a replaced driver
    await closeTrackingSessionsForDelivery(tx, {
      deliveryId,
      organizationId,
      reason: "Driver assignment replaced",
      now,
    });

    const assignment = await tx.deliveryAssignment.create({
      data: {
        deliveryId,
        driverId: driverProfile.id,
        status: AssignmentStatus.ACCEPTED,
        respondedAt: now,
      },
    });

    const resolvedActor = actorUserId.startsWith("own:")
      ? (await tx.user.findUnique({ where: { oidcSubject: actorUserId }, select: { id: true } }))?.id ?? actorUserId
      : actorUserId;

    const event = await tx.deliveryEvent.create({
      data: {
        deliveryId,
        actorUserId: resolvedActor,
        actorRole,
        fromStatus: delivery.status as DeliveryStatus,
        toStatus: delivery.status as DeliveryStatus,
        reason: "Driver assigned",
        metadata: {
          action: "DRIVER_ASSIGNED",
          assignmentId: assignment.id,
          driverId: driverProfile.id,
          driverUserId,
        },
      },
    });

    return { assignment, event };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

/**
 * Unassigns the active driver from a delivery atomically and records a DeliveryEvent.
 */
export async function unassignDriverFromDelivery(
  prisma: PrismaClient,
  input: Omit<AssignDriverInput, "driverUserId">,
) {
  const { deliveryId, organizationId, actorUserId, actorRole } = input;

  if (
    actorRole !== MembershipRole.OWNER &&
    actorRole !== MembershipRole.ADMIN &&
    actorRole !== MembershipRole.DISPATCHER
  ) {
    throw new DeliveryDomainError(403, "FORBIDDEN", "Insufficient permissions to unassign driver");
  }

  return prisma.$transaction(async (tx) => {
    const delivery = await tx.delivery.findFirst({
      where: { id: deliveryId, organizationId },
      select: { id: true, status: true },
    });

    if (!delivery) {
      throw new DeliveryDomainError(404, "NOT_FOUND", "Delivery not found");
    }

    if (TERMINAL_STATUSES.has(delivery.status as DeliveryStatus)) {
      throw new DeliveryDomainError(
        409,
        "CONFLICT",
        `Cannot unassign driver when delivery is in ${delivery.status} state`,
      );
    }

    const now = new Date();
    const cancelled = await tx.deliveryAssignment.updateMany({
      where: {
        deliveryId,
        status: { in: [AssignmentStatus.OFFERED, AssignmentStatus.ACCEPTED] },
      },
      data: {
        status: AssignmentStatus.CANCELLED,
        respondedAt: now,
      },
    });

    if (cancelled.count === 0) {
      throw new DeliveryDomainError(404, "NOT_FOUND", "No active driver assignment found");
    }

    await closeTrackingSessionsForDelivery(tx, {
      deliveryId,
      organizationId,
      reason: "Driver unassigned",
      now,
    });

    const resolvedActor = actorUserId.startsWith("own:")
      ? (await tx.user.findUnique({ where: { oidcSubject: actorUserId }, select: { id: true } }))?.id ?? actorUserId
      : actorUserId;

    const event = await tx.deliveryEvent.create({
      data: {
        deliveryId,
        actorUserId: resolvedActor,
        actorRole,
        fromStatus: delivery.status as DeliveryStatus,
        toStatus: delivery.status as DeliveryStatus,
        reason: "Driver unassigned",
        metadata: { action: "DRIVER_UNASSIGNED" },
      },
    });

    return { unassigned: true, event };
  });
}
