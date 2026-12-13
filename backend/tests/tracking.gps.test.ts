// Tracking session, GPS location ingestion, customer query & auto-close tests
// -----------------------------------------------------------------------------

import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../src/app.js";

let deliveries: any[] = [];
let memberships: any[] = [];
let driverProfiles: any[] = [];
let customerProfiles: any[] = [];
let assignments: any[] = [];
let events: any[] = [];
let trackingSessions: any[] = [];
let locationSamples: any[] = [];
let failNextEventCreate = false;

function addDelivery(overrides: Record<string, unknown> & { id: string; organizationId: string; customerId: string }) {
  const row = {
    trackingCode: `TRK-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
    status: "IN_TRANSIT",
    vehicleType: "MOTORCYCLE",
    pickupAddress: "Rua A, 1",
    pickupLatitude: -23.55,
    pickupLongitude: -46.63,
    dropoffAddress: "Rua B, 2",
    dropoffLatitude: -23.56,
    dropoffLongitude: -46.65,
    securityPin: "987654",
    packageDetails: null,
    estimatedMinutes: null,
    createdAt: new Date(),
    readyAt: null,
    dispatchedAt: null,
    inTransitAt: new Date(),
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

function addDriverProfile(id: string, userId: string, organizationId: string, isApproved = true) {
  driverProfiles.push({ id, userId, organizationId, isApproved, vehicleType: "MOTORCYCLE" });
}

function addCustomerProfile(id: string, userId: string, organizationId: string) {
  customerProfiles.push({ id, userId, organizationId });
}

function addAssignment(deliveryId: string, driverId: string, status = "ACCEPTED") {
  assignments.push({
    id: `asg-${Math.random().toString(36).substring(2, 10)}`,
    deliveryId,
    driverId,
    status,
    assignedAt: new Date(),
    respondedAt: new Date(),
  });
}

function addSession(overrides: Record<string, unknown> & { id: string; organizationId: string; deliveryId: string; driverId: string }) {
  const now = new Date();
  const row = {
    status: "ACTIVE",
    startedAt: now,
    lastLocationAt: null,
    expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
    closedAt: null,
    closeReason: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
  trackingSessions.push(row);
  return row;
}

function applySelect(row: any, select?: Record<string, boolean>) {
  if (!select) return { ...row };
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(select)) {
    if (select[k] && k in row) out[k] = row[k];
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
        const m = memberships.find((i) => i.userId === key.userId && i.organizationId === key.organizationId);
        return m ? applySelect(m, select) : null;
      },
    },
    customerProfile: {
      findUnique: async ({ where, select }: any) => {
        const key = where?.userId_organizationId;
        if (!key) return null;
        const c = customerProfiles.find((i) => i.userId === key.userId && i.organizationId === key.organizationId);
        return c ? applySelect(c, select) : null;
      },
    },
    driverProfile: {
      findUnique: async ({ where, select }: any) => {
        const key = where?.userId_organizationId;
        if (!key) return null;
        const d = driverProfiles.find((i) => i.userId === key.userId && i.organizationId === key.organizationId);
        return d ? applySelect(d, select) : null;
      },
    },
    delivery: {
      findFirst: async ({ where, select }: any) => {
        const d = deliveries.find((i) => i.id === where.id && i.organizationId === where.organizationId);
        return d ? applySelect(d, select) : null;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const d of deliveries) {
          if (d.id === where.id && d.organizationId === where.organizationId && (where.status === undefined || d.status === where.status)) {
            Object.assign(d, data, { updatedAt: new Date() });
            count++;
          }
        }
        return { count };
      },
    },
    deliveryAssignment: {
      findFirst: async ({ where, select }: any) => {
        const allowed = where.status?.in;
        const a = assignments.find((i) => {
          if (where.deliveryId && i.deliveryId !== where.deliveryId) return false;
          if (where.driverId && i.driverId !== where.driverId) return false;
          if (allowed) return allowed.includes(i.status);
          if (where.status && typeof where.status === "string") return i.status === where.status;
          return true;
        });
        return a ? applySelect(a, select) : null;
      },
      updateMany: async ({ where, data }: any) => {
        const allowed = where.status?.in;
        let count = 0;
        for (const a of assignments) {
          if (where.deliveryId && a.deliveryId !== where.deliveryId) continue;
          if (allowed && !allowed.includes(a.status)) continue;
          Object.assign(a, data);
          count++;
        }
        return { count };
      },
      create: async ({ data }: any) => {
        const row = {
          id: `asg-${Math.random().toString(36).substring(2, 10)}`,
          ...data,
          assignedAt: new Date(),
        };
        assignments.push(row);
        return { ...row };
      },
    },
    deliveryEvent: {
      create: async ({ data }: any) => {
        if (failNextEventCreate) {
          failNextEventCreate = false;
          throw new Error("Simulated event insert failure");
        }
        const row = { id: `evt-${Math.random().toString(36).substring(2, 10)}`, ...data, createdAt: new Date() };
        events.push(row);
        return { ...row };
      },
    },
    trackingSession: {
      findFirst: async ({ where, orderBy, select }: any) => {
        let list = trackingSessions.filter((s) => {
          if (where.id && s.id !== where.id) return false;
          if (where.deliveryId && s.deliveryId !== where.deliveryId) return false;
          if (where.organizationId && s.organizationId !== where.organizationId) return false;
          if (where.status && s.status !== where.status) return false;
          return true;
        });
        if (orderBy?.startedAt === "desc") {
          list = [...list].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
        }
        return list[0] ? applySelect(list[0], select) : null;
      },
      create: async ({ data }: any) => {
        const now = new Date();
        const row = {
          id: `ses-${Math.random().toString(36).substring(2, 10)}`,
          lastLocationAt: null,
          closedAt: null,
          closeReason: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        trackingSessions.push(row);
        return { ...row };
      },
      update: async ({ where, data }: any) => {
        const s = trackingSessions.find((i) => i.id === where.id);
        if (!s) throw new Error("Session not found");
        Object.assign(s, data, { updatedAt: new Date() });
        return { ...s };
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const s of trackingSessions) {
          if (where.id && s.id !== where.id) continue;
          if (where.deliveryId && s.deliveryId !== where.deliveryId) continue;
          if (where.organizationId && s.organizationId !== where.organizationId) continue;
          if (where.status && s.status !== where.status) continue;
          if (where.expiresAt?.lte && !(s.expiresAt <= where.expiresAt.lte)) continue;
          Object.assign(s, data, { updatedAt: new Date() });
          count++;
        }
        return { count };
      },
    },
    locationSample: {
      findFirst: async ({ where, orderBy }: any) => {
        let list = locationSamples.filter((s) => s.sessionId === where.sessionId);
        if (orderBy?.receivedAt === "desc") {
          list = [...list].sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime());
        }
        return list[0] ? { ...list[0] } : null;
      },
      create: async ({ data }: any) => {
        const row = {
          id: `loc-${Math.random().toString(36).substring(2, 10)}`,
          ...data,
        };
        locationSamples.push(row);
        return { ...row };
      },
    },
    $transaction: async (fn: (tx: any) => Promise<unknown>) => {
      const snapDeliveries = deliveries.map((d) => ({ ...d }));
      const snapSessions = trackingSessions.map((s) => ({ ...s }));
      const snapSamples = locationSamples.map((l) => ({ ...l }));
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
        deliveryEvent: {
          ...client.deliveryEvent,
          create: async (args: any) => {
            const res = await client.deliveryEvent.create(args);
            modified = true;
            return res;
          },
        },
        trackingSession: {
          ...client.trackingSession,
          updateMany: async (args: any) => {
            const res = await client.trackingSession.updateMany(args);
            if (res.count > 0) modified = true;
            return res;
          },
          create: async (args: any) => {
            modified = true;
            return client.trackingSession.create(args);
          },
        },
      };
      try {
        return await fn(txProxy);
      } catch (err) {
        if (modified) {
          deliveries = snapDeliveries;
          trackingSessions = snapSessions;
          locationSamples = snapSamples;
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

describe("GPS Tracking Sessions, Ingestion, Customer Query & Auto-Close", () => {
  beforeEach(() => {
    deliveries = [];
    memberships = [];
    driverProfiles = [];
    customerProfiles = [];
    assignments = [];
    events = [];
    trackingSessions = [];
    locationSamples = [];
    failNextEventCreate = false;
  });

  async function setupApp(payload: Record<string, unknown>) {
    const app = await buildApp({
      enablePrisma: false,
      enableRedis: false,
      verifyIdToken: createVerifier(payload),
    });
    if (!app.hasDecorator("prisma")) {
      app.decorate("prisma", createMockPrisma());
    }
    return app;
  }

  test("Auth checks: unauthenticated, invalid token, suspended membership", async () => {
    addMembership("drv-susp", "org-a", "DRIVER", "SUSPENDED");
    const appNoAuth = await setupApp({});
    assert.equal((await appNoAuth.inject({ method: "POST", url: "/tracking/deliveries/d1/start" })).statusCode, 401);
    assert.equal(
      (
        await appNoAuth.inject({
          method: "POST",
          url: "/tracking/deliveries/d1/start",
          headers: { authorization: "Bearer bad-token" },
        })
      ).statusCode,
      401,
    );

    const appSusp = await setupApp({ sub: "drv-susp", org: "org-a" });
    assert.equal(
      (
        await appSusp.inject({
          method: "POST",
          url: "/tracking/deliveries/d1/start",
          headers: { authorization: "Bearer valid-token" },
        })
      ).statusCode,
      403,
    );
  });

  test("Start session rules: assigned approved driver succeeds; unassigned, unapproved, wrong state, other org, or duplicate active fail", async () => {
    addMembership("drv-ok", "org-a", "DRIVER");
    addMembership("drv-unassigned", "org-a", "DRIVER");
    addMembership("drv-unapproved", "org-a", "DRIVER");
    addMembership("drv-b", "org-b", "DRIVER");

    addDriverProfile("dp-ok", "drv-ok", "org-a", true);
    addDriverProfile("dp-unassigned", "drv-unassigned", "org-a", true);
    addDriverProfile("dp-unapproved", "drv-unapproved", "org-a", false);
    addDriverProfile("dp-b", "drv-b", "org-b", true);

    addDelivery({ id: "del-ok", organizationId: "org-a", customerId: "c1", status: "IN_TRANSIT" });
    addDelivery({ id: "del-ready", organizationId: "org-a", customerId: "c1", status: "READY" });
    addAssignment("del-ok", "dp-ok", "ACCEPTED");
    addAssignment("del-ok", "dp-unapproved", "ACCEPTED");

    const okApp = await setupApp({ sub: "drv-ok", org: "org-a" });
    const unassignedApp = await setupApp({ sub: "drv-unassigned", org: "org-a" });
    const unapprovedApp = await setupApp({ sub: "drv-unapproved", org: "org-a" });
    const otherOrgApp = await setupApp({ sub: "drv-b", org: "org-b" });

    assert.equal((await unassignedApp.inject({ method: "POST", url: "/tracking/deliveries/del-ok/start", headers: { authorization: "Bearer valid-token" } })).statusCode, 403);
    assert.equal((await unapprovedApp.inject({ method: "POST", url: "/tracking/deliveries/del-ok/start", headers: { authorization: "Bearer valid-token" } })).statusCode, 403);
    assert.equal((await otherOrgApp.inject({ method: "POST", url: "/tracking/deliveries/del-ok/start", headers: { authorization: "Bearer valid-token" } })).statusCode, 404);
    assert.equal((await okApp.inject({ method: "POST", url: "/tracking/deliveries/del-ready/start", headers: { authorization: "Bearer valid-token" } })).statusCode, 400);

    const rStart = await okApp.inject({ method: "POST", url: "/tracking/deliveries/del-ok/start", headers: { authorization: "Bearer valid-token" } });
    assert.equal(rStart.statusCode, 201);

    // Duplicate active session → 409
    const rDup = await okApp.inject({ method: "POST", url: "/tracking/deliveries/del-ok/start", headers: { authorization: "Bearer valid-token" } });
    assert.equal(rDup.statusCode, 409);
  });

  test("GPS ingestion validation: bounds, future/old timestamps, wrong driver, closed/expired session, customer denied, duplicate & rate limit", async () => {
    addMembership("drv-1", "org-a", "DRIVER");
    addMembership("drv-2", "org-a", "DRIVER");
    addMembership("cust-1", "org-a", "CUSTOMER");
    addDriverProfile("dp-1", "drv-1", "org-a", true);
    addDriverProfile("dp-2", "drv-2", "org-a", true);
    addCustomerProfile("cp-1", "cust-1", "org-a");
    addDelivery({ id: "del-1", organizationId: "org-a", customerId: "cp-1", status: "IN_TRANSIT" });
    addAssignment("del-1", "dp-1", "ACCEPTED");
    addSession({ id: "ses-1", organizationId: "org-a", deliveryId: "del-1", driverId: "dp-1" });
    addSession({ id: "ses-closed", organizationId: "org-a", deliveryId: "del-1", driverId: "dp-1", status: "CLOSED" });

    const drv1App = await setupApp({ sub: "drv-1", org: "org-a" });
    const drv2App = await setupApp({ sub: "drv-2", org: "org-a" });
    const custApp = await setupApp({ sub: "cust-1", org: "org-a" });

    const nowIso = new Date().toISOString();

    // Invalid lat/lng
    assert.equal((await drv1App.inject({ method: "POST", url: "/tracking/sessions/ses-1/locations", headers: { authorization: "Bearer valid-token" }, payload: { latitude: 95, longitude: -46.6, capturedAt: nowIso } })).statusCode, 400);
    assert.equal((await drv1App.inject({ method: "POST", url: "/tracking/sessions/ses-1/locations", headers: { authorization: "Bearer valid-token" }, payload: { latitude: -23.5, longitude: 190, capturedAt: nowIso } })).statusCode, 400);

    // Future & old timestamps
    const futureIso = new Date(Date.now() + 120_000).toISOString();
    const oldIso = new Date(Date.now() - 10 * 60_000).toISOString();
    assert.equal((await drv1App.inject({ method: "POST", url: "/tracking/sessions/ses-1/locations", headers: { authorization: "Bearer valid-token" }, payload: { latitude: -23.5, longitude: -46.6, capturedAt: futureIso } })).statusCode, 400);
    assert.equal((await drv1App.inject({ method: "POST", url: "/tracking/sessions/ses-1/locations", headers: { authorization: "Bearer valid-token" }, payload: { latitude: -23.5, longitude: -46.6, capturedAt: oldIso } })).statusCode, 400);

    // Customer cannot send location → 403
    assert.equal((await custApp.inject({ method: "POST", url: "/tracking/sessions/ses-1/locations", headers: { authorization: "Bearer valid-token" }, payload: { latitude: -23.5, longitude: -46.6, capturedAt: nowIso } })).statusCode, 403);

    // Another driver cannot send to ses-1 → 403
    assert.equal((await drv2App.inject({ method: "POST", url: "/tracking/sessions/ses-1/locations", headers: { authorization: "Bearer valid-token" }, payload: { latitude: -23.5, longitude: -46.6, capturedAt: nowIso } })).statusCode, 403);

    // Closed session → 409
    assert.equal((await drv1App.inject({ method: "POST", url: "/tracking/sessions/ses-closed/locations", headers: { authorization: "Bearer valid-token" }, payload: { latitude: -23.5, longitude: -46.6, capturedAt: nowIso } })).statusCode, 409);

    // Valid sample → 201
    const rOk = await drv1App.inject({
      method: "POST",
      url: "/tracking/sessions/ses-1/locations",
      headers: { authorization: "Bearer valid-token" },
      payload: { latitude: -23.5505, longitude: -46.6333, accuracyM: 12, capturedAt: nowIso },
    });
    assert.equal(rOk.statusCode, 201);

    // Exact duplicate → 409
    const rDup = await drv1App.inject({
      method: "POST",
      url: "/tracking/sessions/ses-1/locations",
      headers: { authorization: "Bearer valid-token" },
      payload: { latitude: -23.5505, longitude: -46.6333, capturedAt: nowIso },
    });
    assert.equal(rDup.statusCode, 409);

    // Too frequent (< 2s) with slightly different coordinates → 429
    const rFreq = await drv1App.inject({
      method: "POST",
      url: "/tracking/sessions/ses-1/locations",
      headers: { authorization: "Bearer valid-token" },
      payload: { latitude: -23.551, longitude: -46.634, capturedAt: new Date().toISOString() },
    });
    assert.equal(rFreq.statusCode, 429);
  });

  test("Customer query: owner reads live location, other customer/org denied, closed session hides coords, stale flagged", async () => {
    addMembership("cust-1", "org-a", "CUSTOMER");
    addMembership("cust-2", "org-a", "CUSTOMER");
    addMembership("cust-b", "org-b", "CUSTOMER");
    addMembership("drv-other", "org-a", "DRIVER");
    addCustomerProfile("cp-1", "cust-1", "org-a");
    addCustomerProfile("cp-2", "cust-2", "org-a");
    addCustomerProfile("cp-b", "cust-b", "org-b");
    addDriverProfile("dp-1", "drv-1", "org-a", true);
    addDriverProfile("dp-other", "drv-other", "org-a", true);

    addDelivery({ id: "del-1", organizationId: "org-a", customerId: "cp-1", status: "IN_TRANSIT" });
    addDelivery({ id: "del-none", organizationId: "org-a", customerId: "cp-1", status: "READY" });
    addSession({ id: "ses-1", organizationId: "org-a", deliveryId: "del-1", driverId: "dp-1", lastLocationAt: new Date(Date.now() - 5 * 60_000) });
    locationSamples.push({
      id: "loc-stale",
      sessionId: "ses-1",
      deliveryId: "del-1",
      driverId: "dp-1",
      latitude: -23.55,
      longitude: -46.63,
      accuracyM: 10,
      heading: 90,
      speedMps: 8,
      capturedAt: new Date(Date.now() - 5 * 60_000),
      receivedAt: new Date(Date.now() - 5 * 60_000),
    });

    const cust1App = await setupApp({ sub: "cust-1", org: "org-a" });
    const cust2App = await setupApp({ sub: "cust-2", org: "org-a" });
    const custBApp = await setupApp({ sub: "cust-b", org: "org-b" });
    const drvOtherApp = await setupApp({ sub: "drv-other", org: "org-a" });

    // Owner gets location + isStale: true, no securityPin
    const rOwn = await cust1App.inject({ method: "GET", url: "/tracking/deliveries/del-1", headers: { authorization: "Bearer valid-token" } });
    assert.equal(rOwn.statusCode, 200);
    const bodyOwn = JSON.parse(rOwn.body);
    assert.equal(bodyOwn.trackingStatus, "ACTIVE");
    assert.equal(bodyOwn.lastLocation.latitude, -23.55);
    assert.equal(bodyOwn.isStale, true);
    assert.equal(bodyOwn.securityPin, undefined);

    // Nonexistent session → NONE
    const rNone = await cust1App.inject({ method: "GET", url: "/tracking/deliveries/del-none", headers: { authorization: "Bearer valid-token" } });
    assert.equal(rNone.statusCode, 200);
    assert.equal(JSON.parse(rNone.body).trackingStatus, "NONE");

    // Another customer in same org → 403
    assert.equal((await cust2App.inject({ method: "GET", url: "/tracking/deliveries/del-1", headers: { authorization: "Bearer valid-token" } })).statusCode, 403);
    // Unassigned driver → 403
    assert.equal((await drvOtherApp.inject({ method: "GET", url: "/tracking/deliveries/del-1", headers: { authorization: "Bearer valid-token" } })).statusCode, 403);
    // Other org → 404
    assert.equal((await custBApp.inject({ method: "GET", url: "/tracking/deliveries/del-1", headers: { authorization: "Bearer valid-token" } })).statusCode, 404);

    // Closed session hides coordinates
    trackingSessions[0].status = "CLOSED";
    trackingSessions[0].closedAt = new Date();
    const rClosed = await cust1App.inject({ method: "GET", url: "/tracking/deliveries/del-1", headers: { authorization: "Bearer valid-token" } });
    assert.equal(rClosed.statusCode, 200);
    assert.equal(JSON.parse(rClosed.body).lastLocation, null);
  });

  test("Auto-close on DELIVERED, CANCELLED, DELIVERY_FAILED, unassignment, expiry, and rollback on event failure", async () => {
    addMembership("admin-1", "org-a", "ADMIN");
    addMembership("drv-1", "org-a", "DRIVER");
    addDriverProfile("dp-1", "drv-1", "org-a", true);

    addDelivery({ id: "del-done", organizationId: "org-a", customerId: "c1", status: "IN_TRANSIT" });
    addDelivery({ id: "del-cancel", organizationId: "org-a", customerId: "c1", status: "IN_TRANSIT" });
    addDelivery({ id: "del-fail", organizationId: "org-a", customerId: "c1", status: "IN_TRANSIT" });
    addDelivery({ id: "del-unassign", organizationId: "org-a", customerId: "c1", status: "IN_TRANSIT" });
    addDelivery({ id: "del-exp", organizationId: "org-a", customerId: "c1", status: "IN_TRANSIT" });

    addAssignment("del-unassign", "dp-1", "ACCEPTED");
    addAssignment("del-exp", "dp-1", "ACCEPTED");

    addSession({ id: "ses-done", organizationId: "org-a", deliveryId: "del-done", driverId: "dp-1" });
    addSession({ id: "ses-cancel", organizationId: "org-a", deliveryId: "del-cancel", driverId: "dp-1" });
    addSession({ id: "ses-fail", organizationId: "org-a", deliveryId: "del-fail", driverId: "dp-1" });
    addSession({ id: "ses-unassign", organizationId: "org-a", deliveryId: "del-unassign", driverId: "dp-1" });
    addSession({
      id: "ses-exp",
      organizationId: "org-a",
      deliveryId: "del-exp",
      driverId: "dp-1",
      expiresAt: new Date(Date.now() - 10_000),
    });

    const adminApp = await setupApp({ sub: "admin-1", org: "org-a" });
    const drvApp = await setupApp({ sub: "drv-1", org: "org-a" });

    // Rollback test: if DeliveryEvent fails during DELIVERED transition, session stays ACTIVE
    failNextEventCreate = true;
    const rRb = await adminApp.inject({
      method: "POST",
      url: "/delivery/del-done/transition",
      headers: { authorization: "Bearer valid-token" },
      payload: { targetStatus: "DELIVERED" },
    });
    assert.equal(rRb.statusCode, 500);
    assert.equal(trackingSessions.find((s) => s.id === "ses-done").status, "ACTIVE");

    // DELIVERED closes session
    await adminApp.inject({ method: "POST", url: "/delivery/del-done/transition", headers: { authorization: "Bearer valid-token" }, payload: { targetStatus: "DELIVERED" } });
    assert.equal(trackingSessions.find((s) => s.id === "ses-done").status, "CLOSED");

    // CANCELLED closes session
    await adminApp.inject({ method: "POST", url: "/delivery/del-cancel/transition", headers: { authorization: "Bearer valid-token" }, payload: { targetStatus: "CANCELLED" } });
    assert.equal(trackingSessions.find((s) => s.id === "ses-cancel").status, "CLOSED");

    // DELIVERY_FAILED closes session
    await adminApp.inject({ method: "POST", url: "/delivery/del-fail/transition", headers: { authorization: "Bearer valid-token" }, payload: { targetStatus: "DELIVERY_FAILED" } });
    assert.equal(trackingSessions.find((s) => s.id === "ses-fail").status, "CLOSED");

    // Unassignment closes session
    await adminApp.inject({ method: "DELETE", url: "/delivery/del-unassign/assignment", headers: { authorization: "Bearer valid-token" } });
    assert.equal(trackingSessions.find((s) => s.id === "ses-unassign").status, "CLOSED");

    // Expired session rejects GPS sample with 409 and marks EXPIRED
    const rExp = await drvApp.inject({
      method: "POST",
      url: "/tracking/sessions/ses-exp/locations",
      headers: { authorization: "Bearer valid-token" },
      payload: { latitude: -23.55, longitude: -46.63, capturedAt: new Date().toISOString() },
    });
    assert.equal(rExp.statusCode, 409);
    assert.equal(trackingSessions.find((s) => s.id === "ses-exp").status, "EXPIRED");
  });
});
