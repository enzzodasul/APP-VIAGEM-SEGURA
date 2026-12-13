// Delivery route integration tests – authentication, RBAC & multi-tenant isolation
// ---------------------------------------------------------------
// Uses Node's built-in test runner (node:test) and Fastify.inject.
// Each test builds a fresh Fastify app with a **per-instance** injected
// verifyIdToken – NO shared global mutable state.
// ---------------------------------------------------------------

import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../src/app.js";

// ---------------------------------------------------------------
// In-memory data stores (reset per test)
// ---------------------------------------------------------------
interface Delivery {
  id: string;
  organizationId: string;
  customerId: string;
  trackingCode: string;
  status: string;
  pickupAddress: string;
  pickupLatitude: number;
  pickupLongitude: number;
  dropoffAddress: string;
  dropoffLatitude: number;
  dropoffLongitude: number;
  securityPin: string;
  vehicleType: string;
  packageDetails: string | null;
  estimatedMinutes: number | null;
  createdAt: Date;
  updatedAt: Date;
  [key: string]: unknown;
}

interface Membership {
  userId: string;
  organizationId: string;
  role: string;
}

let deliveries: Delivery[] = [];
let memberships: Membership[] = [];

function addDelivery(overrides: Partial<Delivery> & { id: string; organizationId: string; customerId: string }) {
  const d: Delivery = {
    trackingCode: `TRK-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
    status: "CREATED",
    pickupAddress: "Rua A, 123",
    pickupLatitude: -23.5505,
    pickupLongitude: -46.6333,
    dropoffAddress: "Rua B, 456",
    dropoffLatitude: -23.5600,
    dropoffLongitude: -46.6500,
    securityPin: "123456",
    vehicleType: "MOTORCYCLE",
    packageDetails: null,
    estimatedMinutes: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
  deliveries.push(d);
  return d;
}

function addMembership(userId: string, orgId: string, role: string, status = "ACTIVE") {
  memberships.push({ userId, organizationId: orgId, role, status });
}

// ---------------------------------------------------------------
// Mock Prisma client (matches the shape of Prisma calls in routes)
// ---------------------------------------------------------------
function createMockPrisma() {
  return {
    delivery: {
      findMany: async ({ where, select, take = 50, skip = 0 }: any) => {
        const filtered = deliveries
          .filter((d) => {
            if (where.organizationId && d.organizationId !== where.organizationId) return false;
            if (where.status && d.status !== where.status) return false;
            if (where.customerId && d.customerId !== where.customerId) return false;
            return true;
          })
          .slice(skip, skip + take);
        if (!select) return filtered;
        return filtered.map((d) => {
          const result: Record<string, unknown> = {};
          for (const key of Object.keys(select)) {
            if (select[key] && key in d) result[key] = d[key as keyof Delivery];
          }
          return result;
        });
      },

      findFirst: async ({ where, select }: any) => {
        const d = deliveries.find(
          (d) => d.id === where.id && d.organizationId === where.organizationId,
        );
        if (!d) return null;
        // Respect select (strip securityPin if not selected)
        if (select) {
          const result: Record<string, unknown> = {};
          for (const key of Object.keys(select)) {
            if (select[key] && key in d) result[key] = d[key as keyof Delivery];
          }
          return result;
        }
        return d;
      },

      create: async ({ data, select }: any) => {
        const newDelivery: Delivery = {
          id: `del-${Math.random().toString(36).substring(2, 11)}`,
          organizationId: data.organizationId,
          customerId: data.customerId ?? "unknown",
          trackingCode: data.trackingCode ?? `TRK-${Math.random().toString(36).substring(2, 8)}`,
          status: "CREATED",
          pickupAddress: data.pickupAddress ?? "",
          pickupLatitude: data.pickupLatitude ?? 0,
          pickupLongitude: data.pickupLongitude ?? 0,
          dropoffAddress: data.dropoffAddress ?? "",
          dropoffLatitude: data.dropoffLatitude ?? 0,
          dropoffLongitude: data.dropoffLongitude ?? 0,
          securityPin: data.securityPin ?? "000000",
          vehicleType: data.vehicleType ?? "MOTORCYCLE",
          packageDetails: data.packageDetails ?? null,
          estimatedMinutes: data.estimatedMinutes ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        deliveries.push(newDelivery);
        if (select) {
          const result: Record<string, unknown> = {};
          for (const key of Object.keys(select)) {
            if (select[key] && key in newDelivery) result[key] = newDelivery[key as keyof Delivery];
          }
          return result;
        }
        return newDelivery;
      },

      updateMany: async ({ where, data }: any) => {
        let count = 0;
        deliveries = deliveries.map((d) => {
          if (d.id === where.id && d.organizationId === where.organizationId) {
            count++;
            return { ...d, ...data, updatedAt: new Date() };
          }
          return d;
        });
        return { count };
      },

      deleteMany: async ({ where }: any) => {
        const before = deliveries.length;
        deliveries = deliveries.filter(
          (d) => !(d.id === where.id && d.organizationId === where.organizationId),
        );
        return { count: before - deliveries.length };
      },

      findUnique: async ({ where }: any) =>
        deliveries.find((d) => d.id === where.id) ?? null,
    },

    user: {
      findUnique: async ({ where }: any) => {
        if (!where?.oidcSubject) return null;
        if (where.oidcSubject === "kc-sub-distinct-1") {
          return { id: "user-owner", isActive: true };
        }
        return { id: where.oidcSubject, isActive: true };
      },
    },

    membership: {
      findUnique: async ({ where }: any) => {
        const { userId, organizationId } = where.userId_organizationId;
        return (
          memberships.find(
            (m) => m.userId === userId && m.organizationId === organizationId,
          ) ?? null
        );
      },
    },
  };
}

// ---------------------------------------------------------------
// Per-test verifier factory (no global mutable state)
// ---------------------------------------------------------------
function createVerifier(payload: Record<string, unknown>) {
  return async (token: string) => {
    if (token === "bad-token") throw new Error("Invalid token");
    if (token === "timeout-token") throw new Error("JWKS fetch timeout");
    return payload;
  };
}

// ---------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------
describe("Delivery routes – auth, ACL & multi-tenant", () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeEach(async () => {
    deliveries = [];
    memberships = [];
  });

  /** Build a fresh app with a specific verifier payload */
  async function setupApp(payload: Record<string, unknown>) {
    app = await buildApp({
      enablePrisma: false,
      enableRedis: false,
      verifyIdToken: createVerifier(payload),
    });
    if (!app.hasDecorator("prisma")) {
      app.decorate("prisma", createMockPrisma() as any);
    }
    return app;
  }

  // -----------------------------------------------------------------
  // 1. Authentication failures
  // -----------------------------------------------------------------
  test("GET /delivery/:id – no token → 401", async () => {
    await setupApp({});
    const res = await app.inject({ method: "GET", url: "/delivery/any-id" });
    assert.equal(res.statusCode, 401);
  });

  test("GET /delivery/:id – malformed Bearer header → 401", async () => {
    await setupApp({});
    const res = await app.inject({
      method: "GET",
      url: "/delivery/any-id",
      headers: { authorization: "Bearer" },
    });
    assert.equal(res.statusCode, 401);
  });

  test("GET /delivery/:id – invalid token (verify throws) → 401", async () => {
    await setupApp({ sub: "user-x", org: "org-x" });
    const res = await app.inject({
      method: "GET",
      url: "/delivery/any-id",
      headers: { authorization: "Bearer bad-token" },
    });
    assert.equal(res.statusCode, 401);
  });

  // -----------------------------------------------------------------
  // 2. Membership missing → 403
  // -----------------------------------------------------------------
  test("GET /delivery/:id – token valid but no membership → 403", async () => {
    await setupApp({ sub: "no-membership", org: "org-a" });
    const res = await app.inject({
      method: "GET",
      url: "/delivery/any-id",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(res.statusCode, 403);
  });

  // -----------------------------------------------------------------
  // 3. Successful read within organisation
  // -----------------------------------------------------------------
  test("GET /delivery/:id – authorised user reads own delivery → 200", async () => {
    addMembership("user-a", "org-a", "ADMIN");
    addDelivery({ id: "del-123", organizationId: "org-a", customerId: "cust-1" });

    await setupApp({ sub: "user-a", org: "org-a" });
    const res = await app.inject({
      method: "GET",
      url: "/delivery/del-123",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.id, "del-123");
    assert.equal(body.organizationId, "org-a");
    // securityPin must NOT be in response
    assert.equal(body.securityPin, undefined, "securityPin must not leak in GET response");
  });

  // -----------------------------------------------------------------
  // 4. IDOR / BOLA – cross-org access denied
  // -----------------------------------------------------------------
  test("GET /delivery/:id – user from org A cannot read delivery of org B → 404", async () => {
    addMembership("user-a", "org-a", "ADMIN");
    addDelivery({ id: "del-999", organizationId: "org-b", customerId: "cust-2" });

    await setupApp({ sub: "user-a", org: "org-a" });
    const res = await app.inject({
      method: "GET",
      url: "/delivery/del-999",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(res.statusCode, 404);
  });

  // -----------------------------------------------------------------
  // 5. RBAC – create
  // -----------------------------------------------------------------
  test("POST /delivery – DRIVER role lacks create permission → 403", async () => {
    addMembership("driver-1", "org-a", "DRIVER");
    await setupApp({ sub: "driver-1", org: "org-a" });
    const res = await app.inject({
      method: "POST",
      url: "/delivery",
      headers: { authorization: "Bearer valid-token" },
      payload: {
        customerId: "cust-1",
        pickupAddress: "Rua A",
        pickupLatitude: -23.55,
        pickupLongitude: -46.63,
        dropoffAddress: "Rua B",
        dropoffLatitude: -23.56,
        dropoffLongitude: -46.65,
      },
    });
    assert.equal(res.statusCode, 403);
  });

  test("POST /delivery – ADMIN role can create delivery → 201", async () => {
    addMembership("admin-1", "org-a", "ADMIN");
    await setupApp({ sub: "admin-1", org: "org-a" });
    const res = await app.inject({
      method: "POST",
      url: "/delivery",
      headers: { authorization: "Bearer valid-token" },
      payload: {
        customerId: "cust-1",
        pickupAddress: "Rua A, 123",
        pickupLatitude: -23.5505,
        pickupLongitude: -46.6333,
        dropoffAddress: "Rua B, 456",
        dropoffLatitude: -23.5600,
        dropoffLongitude: -46.6500,
      },
    });
    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.body);
    assert.ok(body.id);
    assert.equal(body.organizationId, "org-a");
    assert.ok(body.trackingCode, "trackingCode must be generated");
    // securityPin must NOT be in response
    assert.equal(body.securityPin, undefined, "securityPin must not leak in POST response");
  });

  test("POST /delivery – missing required fields → 400", async () => {
    addMembership("admin-1", "org-a", "ADMIN");
    await setupApp({ sub: "admin-1", org: "org-a" });
    const res = await app.inject({
      method: "POST",
      url: "/delivery",
      headers: { authorization: "Bearer valid-token" },
      payload: { customerId: "cust-1" }, // missing addresses
    });
    assert.equal(res.statusCode, 400);
  });

  // -----------------------------------------------------------------
  // 6. RBAC – update
  // -----------------------------------------------------------------
  test("PATCH /delivery/:id – ADMIN can update → 200", async () => {
    addMembership("admin-1", "org-a", "ADMIN");
    addDelivery({ id: "del-upd", organizationId: "org-a", customerId: "cust-1" });

    await setupApp({ sub: "admin-1", org: "org-a" });
    const res = await app.inject({
      method: "PATCH",
      url: "/delivery/del-upd",
      headers: { authorization: "Bearer valid-token" },
      payload: { status: "READY" },
    });
    assert.equal(res.statusCode, 200);
  });

  test("PATCH /delivery/:id – CUSTOMER cannot update → 403", async () => {
    addMembership("cust-1", "org-a", "CUSTOMER");
    addDelivery({ id: "del-upd2", organizationId: "org-a", customerId: "cust-1" });

    await setupApp({ sub: "cust-1", org: "org-a" });
    const res = await app.inject({
      method: "PATCH",
      url: "/delivery/del-upd2",
      headers: { authorization: "Bearer valid-token" },
      payload: { status: "DELIVERED" },
    });
    assert.equal(res.statusCode, 403);
  });

  // -----------------------------------------------------------------
  // 7. RBAC – delete & cross-org isolation
  // -----------------------------------------------------------------
  test("DELETE /delivery/:id – ADMIN deletes own delivery → 204", async () => {
    addMembership("admin-1", "org-a", "ADMIN");
    addDelivery({ id: "del-del", organizationId: "org-a", customerId: "cust-1" });

    await setupApp({ sub: "admin-1", org: "org-a" });
    const res = await app.inject({
      method: "DELETE",
      url: "/delivery/del-del",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(res.statusCode, 204);
  });

  test("DELETE /delivery/:id – user from other org cannot delete → 404", async () => {
    addMembership("user-b", "org-b", "ADMIN");
    addDelivery({ id: "del-del2", organizationId: "org-a", customerId: "cust-1" });

    await setupApp({ sub: "user-b", org: "org-b" });
    const res = await app.inject({
      method: "DELETE",
      url: "/delivery/del-del2",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(res.statusCode, 404);
  });

  test("GET /delivery – lists only org-scoped deliveries without securityPin", async () => {
    addMembership("admin-1", "org-a", "ADMIN");
    addDelivery({ id: "del-a1", organizationId: "org-a", customerId: "cust-1", status: "CREATED" });
    addDelivery({ id: "del-a2", organizationId: "org-a", customerId: "cust-1", status: "READY" });
    addDelivery({ id: "del-b1", organizationId: "org-b", customerId: "cust-2", status: "CREATED" });

    await setupApp({ sub: "admin-1", org: "org-a" });
    const res = await app.inject({
      method: "GET",
      url: "/delivery?status=READY",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.deliveries.length, 1);
    assert.equal(body.deliveries[0].id, "del-a2");
    assert.equal(body.deliveries[0].securityPin, undefined);
  });

  test("GET /me – returns authenticated user and active org context", async () => {
    addMembership("admin-1", "org-a", "ADMIN");
    await setupApp({ sub: "admin-1", org: "org-a", email: "admin@org-a.test" });

    const res = await app.inject({
      method: "GET",
      url: "/me",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.user.sub, "admin-1");
    assert.equal(body.org.id, "org-a");
    assert.equal(body.org.role, "ADMIN");
  });

  test("GET /me – resolves membership when Keycloak sub differs from internal User.id", async () => {
    addMembership("user-owner", "org-distinct", "ADMIN");
    await setupApp({ sub: "kc-sub-distinct-1", org: "org-distinct", email: "distinct@org.test" });

    const res = await app.inject({
      method: "GET",
      url: "/me",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.user.sub, "kc-sub-distinct-1");
    assert.equal(body.org.id, "org-distinct");
    assert.equal(body.org.role, "ADMIN");
  });
});
