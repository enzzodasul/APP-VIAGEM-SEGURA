import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import { MembershipRole, MembershipStatus } from "@prisma/client";
import { authPlugin } from "../src/plugins/auth.js";
import { orgContextPlugin } from "../src/plugins/orgContext.js";
import { aclPlugin } from "../src/plugins/acl.js";
import { usersRoutes } from "../src/modules/users/users.routes.js";

describe("Users routes – RBAC, multi-tenant isolation & Keycloak compensation", () => {
  let usersDb: Array<{
    id: string;
    email: string;
    fullName: string;
    oidcSubject: string;
    isActive: boolean;
    createdAt: Date;
  }> = [];
  let membershipsDb: Array<{
    userId: string;
    organizationId: string;
    role: MembershipRole;
    status: MembershipStatus;
    createdAt: Date;
  }> = [];

  let currentSub = "kc-admin-1";
  let currentOrg = "org-1";

  beforeEach(() => {
    currentSub = "kc-admin-1";
    currentOrg = "org-1";
    usersDb = [
      {
        id: "u-admin-1",
        email: "admin@org1.test",
        fullName: "Admin Org 1",
        oidcSubject: "kc-admin-1",
        isActive: true,
        createdAt: new Date(),
      },
      {
        id: "u-driver-1",
        email: "driver@org1.test",
        fullName: "Driver Org 1",
        oidcSubject: "kc-driver-1",
        isActive: true,
        createdAt: new Date(),
      },
      {
        id: "u-customer-1",
        email: "cust@org1.test",
        fullName: "Customer Org 1",
        oidcSubject: "kc-customer-1",
        isActive: true,
        createdAt: new Date(),
      },
      {
        id: "u-other-org",
        email: "other@org2.test",
        fullName: "User Org 2",
        oidcSubject: "kc-other-2",
        isActive: true,
        createdAt: new Date(),
      },
    ];
    membershipsDb = [
      {
        userId: "u-admin-1",
        organizationId: "org-1",
        role: MembershipRole.ADMIN,
        status: MembershipStatus.ACTIVE,
        createdAt: new Date(),
      },
      {
        userId: "u-driver-1",
        organizationId: "org-1",
        role: MembershipRole.DRIVER,
        status: MembershipStatus.ACTIVE,
        createdAt: new Date(),
      },
      {
        userId: "u-customer-1",
        organizationId: "org-1",
        role: MembershipRole.CUSTOMER,
        status: MembershipStatus.ACTIVE,
        createdAt: new Date(),
      },
      {
        userId: "u-other-org",
        organizationId: "org-2",
        role: MembershipRole.ADMIN,
        status: MembershipStatus.ACTIVE,
        createdAt: new Date(),
      },
    ];
  });

  async function buildTestApp() {
    const app = Fastify({ logger: false });
    const prismaMock: any = {
      user: {
        findUnique: async ({ where }: any) => {
          if (where?.oidcSubject) {
            return usersDb.find((u) => u.oidcSubject === where.oidcSubject) ?? null;
          }
          if (where?.email) {
            return usersDb.find((u) => u.email === where.email) ?? null;
          }
          return null;
        },
        create: async ({ data }: any) => {
          const u = { id: `u-${usersDb.length + 1}`, ...data, createdAt: new Date() };
          usersDb.push(u);
          return u;
        },
        update: async ({ where, data }: any) => {
          const u = usersDb.find((x) => x.id === where.id);
          if (!u) throw new Error("Not found");
          Object.assign(u, data);
          return u;
        },
      },
      membership: {
        findUnique: async ({ where, include }: any) => {
          const key = where?.userId_organizationId;
          if (!key) return null;
          const m = membershipsDb.find(
            (x) => x.userId === key.userId && x.organizationId === key.organizationId,
          );
          if (!m) return null;
          if (include?.user) {
            return { ...m, user: usersDb.find((u) => u.id === m.userId) };
          }
          return m;
        },
        findMany: async ({ where, include }: any) => {
          const list = membershipsDb.filter((m) => m.organizationId === where.organizationId);
          if (include?.user) {
            return list.map((m) => ({ ...m, user: usersDb.find((u) => u.id === m.userId) }));
          }
          return list;
        },
        create: async ({ data }: any) => {
          const m = { ...data, createdAt: new Date() };
          membershipsDb.push(m);
          return m;
        },
        update: async ({ where, data }: any) => {
          const key = where?.userId_organizationId;
          const m = membershipsDb.find(
            (x) => x.userId === key.userId && x.organizationId === key.organizationId,
          );
          if (!m) throw new Error("Not found");
          Object.assign(m, data);
          return m;
        },
      },
      driverProfile: { create: async ({ data }: any) => data },
      customerProfile: { create: async ({ data }: any) => data },
      $transaction: async (fn: any) => fn(prismaMock),
    };

    app.decorate("prisma", prismaMock);
    app.decorate("verifyIdToken", async () => ({ sub: currentSub, org: currentOrg }));
    await app.register(authPlugin);
    await app.register(orgContextPlugin);
    await app.register(aclPlugin);
    await app.register(usersRoutes, { prefix: "/users" });
    return app;
  }

  it("GET /users lists only users from the authenticated organization", async () => {
    const app = await buildTestApp();
    const res = await app.inject({
      method: "GET",
      url: "/users",
      headers: { authorization: "Bearer token" },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.users.length, 3);
    assert.ok(body.users.every((u: any) => u.email.endsWith("@org1.test")));
  });

  it("GET /users/:id and PATCH /users/:id block access to users of another organization (404)", async () => {
    const app = await buildTestApp();
    const getRes = await app.inject({
      method: "GET",
      url: "/users/u-other-org",
      headers: { authorization: "Bearer token" },
    });
    assert.equal(getRes.statusCode, 404);

    const patchRes = await app.inject({
      method: "PATCH",
      url: "/users/u-other-org",
      headers: { authorization: "Bearer token" },
      payload: { isActive: false },
    });
    assert.equal(patchRes.statusCode, 404);
  });

  it("RBAC blocks DRIVER and CUSTOMER from accessing /users", async () => {
    const app = await buildTestApp();
    currentSub = "kc-driver-1";
    const drvRes = await app.inject({
      method: "GET",
      url: "/users",
      headers: { authorization: "Bearer token" },
    });
    assert.equal(drvRes.statusCode, 403);

    currentSub = "kc-customer-1";
    const custRes = await app.inject({
      method: "POST",
      url: "/users",
      headers: { authorization: "Bearer token" },
      payload: { name: "Test", email: "t@org1.test", password: "Password123!", role: "DRIVER" },
    });
    assert.equal(custRes.statusCode, 403);
  });

  it("POST /users rejects duplicate email with 409", async () => {
    const app = await buildTestApp();
    const res = await app.inject({
      method: "POST",
      url: "/users",
      headers: { authorization: "Bearer token" },
      payload: {
        name: "Duplicado",
        email: "driver@org1.test",
        password: "Password123!",
        role: "DRIVER",
      },
    });
    assert.equal(res.statusCode, 409);
  });
});
