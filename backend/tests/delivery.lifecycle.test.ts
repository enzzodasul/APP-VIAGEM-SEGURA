// Delivery lifecycle, driver assignment, atomic events & concurrency tests
// -------------------------------------------------------------------------
// Uses Node's built-in test runner (node:test) and Fastify.inject.
// Each test builds a fresh Fastify app with a per-instance verifyIdToken.
// Mock Prisma implements transactional snapshot/rollback and optimistic
// concurrency semantics for unit/HTTP verification without a live Postgres DB.

import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../src/app.js";

interface DeliveryRow {
  id: string;
  organizationId: string;
  customerId: string;
  trackingCode: string;
  status: string;
  vehicleType: string;
  pickupAddress: string;
  pickupLatitude: number;
  pickupLongitude: number;
  dropoffAddress: string;
  dropoffLatitude: number;
  dropoffLongitude: number;
  securityPin: string;
  packageDetails: string | null;
  estimatedMinutes: number | null;
  createdAt: Date;
  readyAt: Date | null;
  dispatchedAt: Date | null;
  inTransitAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
  updatedAt: Date;
  [key: string]: unknown;
}

interface MembershipRow {
  userId: string;
  organizationId: string;
  role: string;
  status: string;
}

interface DriverProfileRow {
  id: string;
  userId: string;
  organizationId: string;
  isApproved: boolean;
  vehicleType: string;
}

interface CustomerProfileRow {
  id: string;
  userId: string;
  organizationId: string;
}

interface AssignmentRow {
  id: string;
  deliveryId: string;
  driverId: string;
  status: string;
  assignedAt: Date;
  respondedAt: Date | null;
}

interface EventRow {
  id: string;
  deliveryId: string;
  actorUserId: string;
  actorRole: string;
  fromStatus: string | null;
  toStatus: string;
  reason: string | null;
  latitude: number | null;
  longitude: number | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

let deliveries: DeliveryRow[] = [];
let memberships: MembershipRow[] = [];
let driverProfiles: DriverProfileRow[] = [];
let customerProfiles: CustomerProfileRow[] = [];
let assignments: AssignmentRow[] = [];
let events: EventRow[] = [];
let failNextEventCreate = false;
let yieldInFindFirst = false;

function addDelivery(overrides: Partial<DeliveryRow> & { id: string; organizationId: string; customerId: string }) {
  const row: DeliveryRow = {
    trackingCode: `TRK-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
    status: "CREATED",
    vehicleType: "MOTORCYCLE",
    pickupAddress: "Rua A, 100",
    pickupLatitude: -23.5505,
    pickupLongitude: -46.6333,
    dropoffAddress: "Rua B, 200",
    dropoffLatitude: -23.56,
    dropoffLongitude: -46.65,
    securityPin: "654321",
    packageDetails: null,
    estimatedMinutes: null,
    createdAt: new Date(),
    readyAt: null,
    dispatchedAt: null,
    inTransitAt: null,
    deliveredAt: null,
    cancelledAt: null,
    updatedAt: new Date(),
    ...overrides,
  };
  deliveries.push(row);
  return row;
}

function addMembership(userId: string, organizationId: string, role: string, status = "ACTIVE") {
  memberships.push({ userId, organizationId, role, status });
}

function addDriverProfile(overrides: Partial<DriverProfileRow> & { id: string; userId: string; organizationId: string }) {
  const row: DriverProfileRow = {
    isApproved: true,
    vehicleType: "MOTORCYCLE",
    ...overrides,
  };
  driverProfiles.push(row);
  return row;
}

function addCustomerProfile(id: string, userId: string, organizationId: string) {
  customerProfiles.push({ id, userId, organizationId });
}

function addAssignment(deliveryId: string, driverId: string, status = "ACCEPTED") {
  const row: AssignmentRow = {
    id: `asg-${Math.random().toString(36).substring(2, 10)}`,
    deliveryId,
    driverId,
    status,
    assignedAt: new Date(),
    respondedAt: new Date(),
  };
  assignments.push(row);
  return row;
}

function applySelect<T extends Record<string, unknown>>(row: T, select?: Record<string, boolean>) {
  if (!select) return { ...row };
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(select)) {
    if (select[key] && key in row) {
      out[key] = row[key];
    }
  }
  return out;
}

function createMockPrisma() {
  const client: any = {
    user: {
      findUnique: async ({ where }: any) =>
        where?.oidcSubject ? { id: where.oidcSubject, isActive: true } : null,
    },
    membership: {
      findUnique: async ({ where, select }: any) => {
        const key = where?.userId_organizationId;
        if (!key) return null;
        const m = memberships.find(
          (item) => item.userId === key.userId && item.organizationId === key.organizationId,
        );
        return m ? applySelect(m as any, select) : null;
      },
    },
    customerProfile: {
      findUnique: async ({ where, select }: any) => {
        const key = where?.userId_organizationId;
        if (!key) return null;
        const c = customerProfiles.find(
          (item) => item.userId === key.userId && item.organizationId === key.organizationId,
        );
        return c ? applySelect(c as any, select) : null;
      },
    },
    driverProfile: {
      findUnique: async ({ where, select }: any) => {
        const key = where?.userId_organizationId;
        if (!key) return null;
        const d = driverProfiles.find(
          (item) => item.userId === key.userId && item.organizationId === key.organizationId,
        );
        return d ? applySelect(d as any, select) : null;
      },
    },
    delivery: {
      findFirst: async ({ where, select }: any) => {
        const d = deliveries.find(
          (item) => item.id === where.id && item.organizationId === where.organizationId,
        );
        const snapshot = d ? applySelect(d, select) : null;
        if (yieldInFindFirst && !select) {
          await new Promise((r) => setTimeout(r, 15));
        }
        return snapshot;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const d of deliveries) {
          const matchId = d.id === where.id;
          const matchOrg = d.organizationId === where.organizationId;
          const matchStatus = where.status === undefined || d.status === where.status;
          if (matchId && matchOrg && matchStatus) {
            Object.assign(d, data, { updatedAt: new Date() });
            count++;
          }
        }
        return { count };
      },
    },
    deliveryAssignment: {
      findFirst: async ({ where, select }: any) => {
        const allowedStatuses: string[] | undefined = where.status?.in;
        const a = assignments.find((item) => {
          if (where.deliveryId && item.deliveryId !== where.deliveryId) return false;
          if (where.driverId && item.driverId !== where.driverId) return false;
          if (allowedStatuses) return allowedStatuses.includes(item.status);
          if (where.status && typeof where.status === "string") return item.status === where.status;
          return true;
        });
        return a ? applySelect(a as any, select) : null;
      },
      updateMany: async ({ where, data }: any) => {
        const allowedStatuses: string[] | undefined = where.status?.in;
        let count = 0;
        for (const a of assignments) {
          if (where.deliveryId && a.deliveryId !== where.deliveryId) continue;
          if (allowedStatuses && !allowedStatuses.includes(a.status)) continue;
          Object.assign(a, data);
          count++;
        }
        return { count };
      },
      create: async ({ data }: any) => {
        const row: AssignmentRow = {
          id: `asg-${Math.random().toString(36).substring(2, 10)}`,
          deliveryId: data.deliveryId,
          driverId: data.driverId,
          status: data.status ?? "OFFERED",
          assignedAt: new Date(),
          respondedAt: data.respondedAt ?? null,
        };
        assignments.push(row);
        return { ...row };
      },
    },
    deliveryEvent: {
      findMany: async ({ where }: any) => {
        return events
          .filter((e) => e.deliveryId === where.deliveryId)
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      },
      create: async ({ data }: any) => {
        if (failNextEventCreate) {
          failNextEventCreate = false;
          throw new Error("Simulated DB failure on DeliveryEvent insert");
        }
        const row: EventRow = {
          id: `evt-${Math.random().toString(36).substring(2, 10)}`,
          deliveryId: data.deliveryId,
          actorUserId: data.actorUserId,
          actorRole: data.actorRole,
          fromStatus: data.fromStatus ?? null,
          toStatus: data.toStatus,
          reason: data.reason ?? null,
          latitude: data.latitude ?? null,
          longitude: data.longitude ?? null,
          metadata: data.metadata ?? {},
          createdAt: new Date(),
        };
        events.push(row);
        return { ...row };
      },
    },
    $transaction: async (fn: (tx: any) => Promise<unknown>) => {
      // If failing on event create, snapshot & rollback on error;
      // for concurrent transactions, only rollback if the transaction itself modified state.
      const snapDeliveries = deliveries.map((d) => ({ ...d }));
      const snapAssignments = assignments.map((a) => ({ ...a }));
      const snapEvents = events.map((e) => ({ ...e }));
      let modified = false;
      const txProxy = {
        ...client,
        delivery: {
          ...client.delivery,
          updateMany: async (args: any) => {
            const res = await client.delivery.updateMany(args);
            if (res.count > 0) modified = true;
            return res;
          },
        },
        deliveryAssignment: {
          ...client.deliveryAssignment,
          updateMany: async (args: any) => {
            const res = await client.deliveryAssignment.updateMany(args);
            if (res.count > 0) modified = true;
            return res;
          },
          create: async (args: any) => {
            modified = true;
            return client.deliveryAssignment.create(args);
          },
        },
        deliveryEvent: {
          ...client.deliveryEvent,
          create: async (args: any) => {
            const res = await client.deliveryEvent.create(args);
            modified = true;
            return res;
          },
        },
      };
      try {
        return await fn(txProxy);
      } catch (err) {
        if (modified) {
          deliveries = snapDeliveries;
          assignments = snapAssignments;
          events = snapEvents;
        }
        throw err;
      }
    },
  };
  return client;
}

function createVerifier(payload: Record<string, unknown>) {
  return async (token: string) => {
    if (token === "valid-token") return payload;
    throw new Error("Invalid token");
  };
}

describe("Delivery Lifecycle, Driver Assignment & Concurrency", () => {
  beforeEach(() => {
    deliveries = [];
    memberships = [];
    driverProfiles = [];
    customerProfiles = [];
    assignments = [];
    events = [];
    failNextEventCreate = false;
    yieldInFindFirst = false;
  });

  async function setupApp(payload: Record<string, unknown>, prismaMock = createMockPrisma()) {
    const app = await buildApp({
      enablePrisma: false,
      enableRedis: false,
      verifyIdToken: createVerifier(payload),
    });
    if (!app.hasDecorator("prisma")) {
      app.decorate("prisma", prismaMock);
    }
    return app;
  }

  test("Full happy-path lifecycle: CREATED → READY → DISPATCHED → IN_TRANSIT → DELIVERED with atomic events & no securityPin leak", async () => {
    addMembership("admin-1", "org-a", "ADMIN");
    addMembership("driver-1", "org-a", "DRIVER");
    addDriverProfile({ id: "drv-prof-1", userId: "driver-1", organizationId: "org-a" });
    addDelivery({ id: "del-1", organizationId: "org-a", customerId: "cust-1", status: "CREATED" });

    const adminApp = await setupApp({ sub: "admin-1", org: "org-a" });
    const driverApp = await setupApp({ sub: "driver-1", org: "org-a" });

    // 1. CREATED → READY
    const r1 = await adminApp.inject({
      method: "POST",
      url: "/delivery/del-1/transition",
      headers: { authorization: "Bearer valid-token" },
      payload: { targetStatus: "READY" },
    });
    assert.equal(r1.statusCode, 200);
    const b1 = JSON.parse(r1.body);
    assert.equal(b1.delivery.status, "READY");
    assert.equal(b1.delivery.securityPin, undefined);
    assert.equal(b1.event.fromStatus, "CREATED");
    assert.equal(b1.event.toStatus, "READY");

    // 2. Assign driver
    const rAssign = await adminApp.inject({
      method: "POST",
      url: "/delivery/del-1/assign",
      headers: { authorization: "Bearer valid-token" },
      payload: { driverUserId: "driver-1" },
    });
    assert.equal(rAssign.statusCode, 200);
    assert.equal(JSON.parse(rAssign.body).assignment.driverId, "drv-prof-1");

    // 3. READY → DISPATCHED
    const r2 = await adminApp.inject({
      method: "POST",
      url: "/delivery/del-1/transition",
      headers: { authorization: "Bearer valid-token" },
      payload: { targetStatus: "DISPATCHED" },
    });
    assert.equal(r2.statusCode, 200);
    assert.equal(JSON.parse(r2.body).delivery.status, "DISPATCHED");

    // 4. DISPATCHED → IN_TRANSIT (by assigned DRIVER)
    const r3 = await driverApp.inject({
      method: "POST",
      url: "/delivery/del-1/transition",
      headers: { authorization: "Bearer valid-token" },
      payload: { targetStatus: "IN_TRANSIT", latitude: -23.55, longitude: -46.63 },
    });
    assert.equal(r3.statusCode, 200);
    assert.equal(JSON.parse(r3.body).delivery.status, "IN_TRANSIT");

    // 5. IN_TRANSIT → DELIVERED (by assigned DRIVER)
    const r4 = await driverApp.inject({
      method: "POST",
      url: "/delivery/del-1/transition",
      headers: { authorization: "Bearer valid-token" },
      payload: { targetStatus: "DELIVERED", securityPin: "654321" },
    });
    assert.equal(r4.statusCode, 200);
    const b4 = JSON.parse(r4.body);
    assert.equal(b4.delivery.status, "DELIVERED");
    assert.equal(b4.delivery.securityPin, undefined);

    // 6. Events history
    const rEvents = await adminApp.inject({
      method: "GET",
      url: "/delivery/del-1/events",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(rEvents.statusCode, 200);
    const evtBody = JSON.parse(rEvents.body);
    assert.equal(evtBody.events.length, 5); // READY, ASSIGNED, DISPATCHED, IN_TRANSIT, DELIVERED
  });

  test("Allowed cancellation and DELIVERY_FAILED transitions", async () => {
    addMembership("admin-1", "org-a", "ADMIN");
    addMembership("driver-1", "org-a", "DRIVER");
    addDriverProfile({ id: "drv-prof-1", userId: "driver-1", organizationId: "org-a" });
    addDelivery({ id: "del-cancel", organizationId: "org-a", customerId: "cust-1", status: "READY" });
    addDelivery({ id: "del-fail", organizationId: "org-a", customerId: "cust-1", status: "IN_TRANSIT" });
    addAssignment("del-fail", "drv-prof-1", "ACCEPTED");

    const adminApp = await setupApp({ sub: "admin-1", org: "org-a" });
    const driverApp = await setupApp({ sub: "driver-1", org: "org-a" });

    const rCancel = await adminApp.inject({
      method: "POST",
      url: "/delivery/del-cancel/transition",
      headers: { authorization: "Bearer valid-token" },
      payload: { targetStatus: "CANCELLED", reason: "Customer requested" },
    });
    assert.equal(rCancel.statusCode, 200);
    assert.equal(JSON.parse(rCancel.body).delivery.status, "CANCELLED");

    const rFail = await driverApp.inject({
      method: "POST",
      url: "/delivery/del-fail/transition",
      headers: { authorization: "Bearer valid-token" },
      payload: { targetStatus: "DELIVERY_FAILED", reason: "Recipient absent" },
    });
    assert.equal(rFail.statusCode, 200);
    assert.equal(JSON.parse(rFail.body).delivery.status, "DELIVERY_FAILED");
  });

  test("Invalid state transitions are rejected with 400", async () => {
    addMembership("admin-1", "org-a", "ADMIN");
    addDelivery({ id: "del-1", organizationId: "org-a", customerId: "cust-1", status: "CREATED" });
    addDelivery({ id: "del-done", organizationId: "org-a", customerId: "cust-1", status: "DELIVERED" });

    const adminApp = await setupApp({ sub: "admin-1", org: "org-a" });

    const r1 = await adminApp.inject({
      method: "POST",
      url: "/delivery/del-1/transition",
      headers: { authorization: "Bearer valid-token" },
      payload: { targetStatus: "DELIVERED" },
    });
    assert.equal(r1.statusCode, 400);

    const r2 = await adminApp.inject({
      method: "POST",
      url: "/delivery/del-done/transition",
      headers: { authorization: "Bearer valid-token" },
      payload: { targetStatus: "READY" },
    });
    assert.equal(r2.statusCode, 400);
  });

  test("CUSTOMER cannot transition status or assign driver → 403", async () => {
    addMembership("cust-user", "org-a", "CUSTOMER");
    addDelivery({ id: "del-1", organizationId: "org-a", customerId: "cust-1", status: "CREATED" });

    const custApp = await setupApp({ sub: "cust-user", org: "org-a" });

    const rStatus = await custApp.inject({
      method: "POST",
      url: "/delivery/del-1/transition",
      headers: { authorization: "Bearer valid-token" },
      payload: { targetStatus: "READY" },
    });
    assert.equal(rStatus.statusCode, 403);

    const rAssign = await custApp.inject({
      method: "POST",
      url: "/delivery/del-1/assign",
      headers: { authorization: "Bearer valid-token" },
      payload: { driverUserId: "driver-1" },
    });
    assert.equal(rAssign.statusCode, 403);
  });

  test("Unassigned DRIVER cannot transition delivery → 403", async () => {
    addMembership("driver-unassigned", "org-a", "DRIVER");
    addDriverProfile({ id: "drv-unassigned", userId: "driver-unassigned", organizationId: "org-a" });
    addDelivery({ id: "del-1", organizationId: "org-a", customerId: "cust-1", status: "DISPATCHED" });

    const driverApp = await setupApp({ sub: "driver-unassigned", org: "org-a" });

    const r = await driverApp.inject({
      method: "POST",
      url: "/delivery/del-1/transition",
      headers: { authorization: "Bearer valid-token" },
      payload: { targetStatus: "IN_TRANSIT" },
    });
    assert.equal(r.statusCode, 403);
  });

  test("DRIVER cannot assign drivers or perform admin-only transition CREATED → READY → 403", async () => {
    addMembership("driver-1", "org-a", "DRIVER");
    addDriverProfile({ id: "drv-1", userId: "driver-1", organizationId: "org-a" });
    addDelivery({ id: "del-1", organizationId: "org-a", customerId: "cust-1", status: "CREATED" });

    const driverApp = await setupApp({ sub: "driver-1", org: "org-a" });

    const rAssign = await driverApp.inject({
      method: "POST",
      url: "/delivery/del-1/assign",
      headers: { authorization: "Bearer valid-token" },
      payload: { driverUserId: "driver-1" },
    });
    assert.equal(rAssign.statusCode, 403);

    const rReady = await driverApp.inject({
      method: "POST",
      url: "/delivery/del-1/transition",
      headers: { authorization: "Bearer valid-token" },
      payload: { targetStatus: "READY" },
    });
    assert.equal(rReady.statusCode, 403);
  });

  test("Cannot assign driver from another organization → 400", async () => {
    addMembership("admin-a", "org-a", "ADMIN");
    addMembership("driver-b", "org-b", "DRIVER");
    addDriverProfile({ id: "drv-b", userId: "driver-b", organizationId: "org-b" });
    addDelivery({ id: "del-a", organizationId: "org-a", customerId: "cust-a", status: "READY" });

    const adminApp = await setupApp({ sub: "admin-a", org: "org-a" });

    const r = await adminApp.inject({
      method: "POST",
      url: "/delivery/del-a/assign",
      headers: { authorization: "Bearer valid-token" },
      payload: { driverUserId: "driver-b" },
    });
    assert.equal(r.statusCode, 400);
  });

  test("Suspended membership is rejected with 403; cross-org delivery access returns 404", async () => {
    addMembership("suspended-user", "org-a", "ADMIN", "SUSPENDED");
    addMembership("admin-b", "org-b", "ADMIN", "ACTIVE");
    addDelivery({ id: "del-a", organizationId: "org-a", customerId: "cust-a", status: "CREATED" });

    const suspendedApp = await setupApp({ sub: "suspended-user", org: "org-a" });
    const rSuspended = await suspendedApp.inject({
      method: "POST",
      url: "/delivery/del-a/transition",
      headers: { authorization: "Bearer valid-token" },
      payload: { targetStatus: "READY" },
    });
    assert.equal(rSuspended.statusCode, 403);

    const orgBApp = await setupApp({ sub: "admin-b", org: "org-b" });
    const rCrossOrg = await orgBApp.inject({
      method: "POST",
      url: "/delivery/del-a/transition",
      headers: { authorization: "Bearer valid-token" },
      payload: { targetStatus: "READY" },
    });
    assert.equal(rCrossOrg.statusCode, 404);
  });

  test("CUSTOMER can only inspect own delivery events/assignment, not another customer's → 403", async () => {
    addMembership("cust-user-1", "org-a", "CUSTOMER");
    addCustomerProfile("cust-1", "cust-user-1", "org-a");
    addCustomerProfile("cust-2", "cust-user-2", "org-a");
    addDelivery({ id: "del-own", organizationId: "org-a", customerId: "cust-1" });
    addDelivery({ id: "del-other", organizationId: "org-a", customerId: "cust-2" });

    const custApp = await setupApp({ sub: "cust-user-1", org: "org-a" });

    const rOwn = await custApp.inject({
      method: "GET",
      url: "/delivery/del-own/events",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(rOwn.statusCode, 200);

    const rOther = await custApp.inject({
      method: "GET",
      url: "/delivery/del-other/events",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(rOther.statusCode, 403);
  });

  test("Transaction rollback when DeliveryEvent creation fails", async () => {
    addMembership("admin-1", "org-a", "ADMIN");
    addDelivery({ id: "del-rb", organizationId: "org-a", customerId: "cust-1", status: "CREATED" });

    const adminApp = await setupApp({ sub: "admin-1", org: "org-a" });
    failNextEventCreate = true;

    const r = await adminApp.inject({
      method: "POST",
      url: "/delivery/del-rb/transition",
      headers: { authorization: "Bearer valid-token" },
      payload: { targetStatus: "READY" },
    });
    assert.equal(r.statusCode, 500);
    // Status must have rolled back to CREATED and no event persisted
    assert.equal(deliveries[0].status, "CREATED");
    assert.equal(events.length, 0);
  });

  test("Concurrent status transitions: one succeeds (200) and the second gets 409 CONFLICT without duplicate events", async () => {
    addMembership("admin-1", "org-a", "ADMIN");
    addDelivery({ id: "del-conc", organizationId: "org-a", customerId: "cust-1", status: "CREATED" });
    yieldInFindFirst = true;

    const adminApp = await setupApp({ sub: "admin-1", org: "org-a" });

    const [r1, r2] = await Promise.all([
      adminApp.inject({
        method: "POST",
        url: "/delivery/del-conc/transition",
        headers: { authorization: "Bearer valid-token" },
        payload: { targetStatus: "READY" },
      }),
      adminApp.inject({
        method: "POST",
        url: "/delivery/del-conc/transition",
        headers: { authorization: "Bearer valid-token" },
        payload: { targetStatus: "READY" },
      }),
    ]);

    const codes = [r1.statusCode, r2.statusCode].sort();
    assert.deepEqual(codes, [200, 409]);
    assert.equal(deliveries[0].status, "READY");
    assert.equal(events.length, 1);
  });

  test("Simultaneous driver assignment: only one ACCEPTED assignment remains active", async () => {
    addMembership("admin-1", "org-a", "ADMIN");
    addMembership("driver-1", "org-a", "DRIVER");
    addMembership("driver-2", "org-a", "DRIVER");
    addDriverProfile({ id: "drv-1", userId: "driver-1", organizationId: "org-a" });
    addDriverProfile({ id: "drv-2", userId: "driver-2", organizationId: "org-a" });
    addDelivery({ id: "del-asg", organizationId: "org-a", customerId: "cust-1", status: "READY" });

    const adminApp = await setupApp({ sub: "admin-1", org: "org-a" });

    const [r1, r2] = await Promise.all([
      adminApp.inject({
        method: "POST",
        url: "/delivery/del-asg/assign",
        headers: { authorization: "Bearer valid-token" },
        payload: { driverUserId: "driver-1" },
      }),
      adminApp.inject({
        method: "POST",
        url: "/delivery/del-asg/assign",
        headers: { authorization: "Bearer valid-token" },
        payload: { driverUserId: "driver-2" },
      }),
    ]);

    assert.equal(r1.statusCode, 200);
    assert.equal(r2.statusCode, 200);

    const active = assignments.filter((a) => a.deliveryId === "del-asg" && a.status === "ACCEPTED");
    assert.equal(active.length, 1);

    const rGet = await adminApp.inject({
      method: "GET",
      url: "/delivery/del-asg/assignment",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(rGet.statusCode, 200);
    assert.equal(JSON.parse(rGet.body).assignment.status, "ACCEPTED");

    // Unassign works cleanly
    const rDel = await adminApp.inject({
      method: "DELETE",
      url: "/delivery/del-asg/assignment",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(rDel.statusCode, 200);
    assert.equal(assignments.filter((a) => a.status === "ACCEPTED").length, 0);
  });
});
