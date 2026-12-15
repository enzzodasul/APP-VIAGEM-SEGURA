import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import { MembershipRole, MembershipStatus } from "@prisma/client";
import { authPlugin } from "../src/plugins/auth.js";
import { orgContextPlugin } from "../src/plugins/orgContext.js";
import { aclPlugin } from "../src/plugins/acl.js";
import { usersRoutes } from "../src/modules/users/users.routes.js";
import { env } from "../src/config/env.js";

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
      $transaction: async (fn: any) => {
        if ((app as any)._failNextTransaction) {
          throw new Error("Simulated PostgreSQL transaction failure");
        }
        return fn(prismaMock);
      },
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

  it("POST /users persists Keycloak sub as oidcSubject and creates Membership + profile", async () => {
    env.KEYCLOAK_ADMIN_URL = "http://kc.local";
    env.KEYCLOAK_ADMIN_REALM = "viagem";
    env.KEYCLOAK_ADMIN_CLIENT_ID = "admin-cli";
    env.KEYCLOAK_ADMIN_CLIENT_SECRET = "secret";

    const originalFetch = globalThis.fetch;
    const kcSub = "kc-real-sub-999";
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/protocol/openid-connect/token")) {
        return new Response(JSON.stringify({ access_token: "adm-tok" }), { status: 200 });
      }
      if (url.endsWith("/users") && init?.method === "POST") {
        return new Response(null, {
          status: 201,
          headers: { location: `http://kc.local/admin/realms/viagem/users/${kcSub}` },
        });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    try {
      const app = await buildTestApp();
      const res = await app.inject({
        method: "POST",
        url: "/users",
        headers: { authorization: "Bearer token" },
        payload: {
          name: "Novo Motorista",
          email: "novo@org1.test",
          password: "Password123!",
          role: "DRIVER",
        },
      });
      assert.equal(res.statusCode, 201);
      const createdUser = usersDb.find((u) => u.email === "novo@org1.test");
      assert.ok(createdUser);
      assert.equal(createdUser.oidcSubject, kcSub);
      assert.notEqual(createdUser.id, kcSub);
      const createdMembership = membershipsDb.find((m) => m.userId === createdUser.id);
      assert.ok(createdMembership);
      assert.equal(createdMembership.role, MembershipRole.DRIVER);
      assert.equal(createdMembership.status, MembershipStatus.ACTIVE);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("POST /users calls deleteKeycloakUser when PostgreSQL transaction fails", async () => {
    env.KEYCLOAK_ADMIN_URL = "http://kc.local";
    env.KEYCLOAK_ADMIN_REALM = "viagem";
    env.KEYCLOAK_ADMIN_CLIENT_ID = "admin-cli";
    env.KEYCLOAK_ADMIN_CLIENT_SECRET = "secret";

    const originalFetch = globalThis.fetch;
    const kcSub = "kc-rollback-sub-123";
    const deletedUrls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/protocol/openid-connect/token")) {
        return new Response(JSON.stringify({ access_token: "adm-tok" }), { status: 200 });
      }
      if (url.endsWith("/users") && init?.method === "POST") {
        return new Response(null, {
          status: 201,
          headers: { location: `http://kc.local/admin/realms/viagem/users/${kcSub}` },
        });
      }
      if (url.endsWith(`/users/${kcSub}`) && init?.method === "DELETE") {
        deletedUrls.push(url);
        return new Response(null, { status: 204 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    try {
      const app = await buildTestApp();
      (app as any)._failNextTransaction = true;
      const res = await app.inject({
        method: "POST",
        url: "/users",
        headers: { authorization: "Bearer token" },
        payload: {
          name: "Falha DB",
          email: "falhadb@org1.test",
          password: "Password123!",
          role: "DRIVER",
        },
      });
      assert.equal(res.statusCode, 500);
      assert.equal(deletedUrls.length, 1);
      assert.ok(deletedUrls[0].endsWith(`/users/${kcSub}`));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("PATCH /users/:id restores previous Keycloak state when PostgreSQL transaction fails", async () => {
    env.KEYCLOAK_ADMIN_URL = "http://kc.local";
    env.KEYCLOAK_ADMIN_REALM = "viagem";
    env.KEYCLOAK_ADMIN_CLIENT_ID = "admin-cli";
    env.KEYCLOAK_ADMIN_CLIENT_SECRET = "secret";

    const originalFetch = globalThis.fetch;
    const putPayloads: any[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/protocol/openid-connect/token")) {
        return new Response(JSON.stringify({ access_token: "adm-tok" }), { status: 200 });
      }
      if (url.includes("/users/kc-driver-1") && init?.method === "PUT") {
        putPayloads.push(JSON.parse(String(init.body)));
        return new Response(null, { status: 204 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    try {
      const app = await buildTestApp();
      (app as any)._failNextTransaction = true;
      const res = await app.inject({
        method: "PATCH",
        url: "/users/u-driver-1",
        headers: { authorization: "Bearer token" },
        payload: { name: "Nome Alterado", isActive: false },
      });
      assert.equal(res.statusCode, 500);
      assert.equal(putPayloads.length, 2);
      assert.equal(putPayloads[0].enabled, false);
      assert.equal(putPayloads[1].firstName, "Driver");
      assert.equal(putPayloads[1].enabled, true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("PATCH /users/:id logs error and returns 500 if Keycloak compensation also fails", async () => {
    env.KEYCLOAK_ADMIN_URL = "http://kc.local";
    env.KEYCLOAK_ADMIN_REALM = "viagem";
    env.KEYCLOAK_ADMIN_CLIENT_ID = "admin-cli";
    env.KEYCLOAK_ADMIN_CLIENT_SECRET = "secret";

    const originalFetch = globalThis.fetch;
    let putCount = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/protocol/openid-connect/token")) {
        return new Response(JSON.stringify({ access_token: "adm-tok" }), { status: 200 });
      }
      if (url.includes("/users/kc-driver-1") && init?.method === "PUT") {
        putCount += 1;
        if (putCount === 1) {
          return new Response(null, { status: 204 });
        }
        return new Response("Keycloak compensation error", { status: 500 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    try {
      const app = await buildTestApp();
      (app as any)._failNextTransaction = true;
      const loggedErrors: any[] = [];
      app.addHook("onRequest", async (req) => {
        const origErr = req.log.error.bind(req.log);
        req.log.error = ((...args: any[]) => {
          loggedErrors.push(args);
          return origErr(...args);
        }) as any;
      });

      const res = await app.inject({
        method: "PATCH",
        url: "/users/u-driver-1",
        headers: { authorization: "Bearer token" },
        payload: { name: "Nome Alterado", isActive: false },
      });
      assert.equal(res.statusCode, 500);
      assert.equal(putCount, 2);
      assert.ok(loggedErrors.length >= 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("POST /users without password creates CUSTOMER, omits credentials, and sends UPDATE_PASSWORD invite after DB transaction", async () => {
    env.KEYCLOAK_ADMIN_URL = "http://kc.local";
    env.KEYCLOAK_ADMIN_REALM = "viagem";
    env.KEYCLOAK_ADMIN_CLIENT_ID = "admin-cli";
    env.KEYCLOAK_ADMIN_CLIENT_SECRET = "secret";

    const originalFetch = globalThis.fetch;
    const kcSub = "kc-invite-sub-1";
    let createdPayload: any = null;
    let inviteCalled = false;
    let userAlreadyInDbWhenInviteCalled = false;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/protocol/openid-connect/token")) {
        return new Response(JSON.stringify({ access_token: "adm-tok" }), { status: 200 });
      }
      if (url.endsWith("/users") && init?.method === "POST") {
        createdPayload = JSON.parse(String(init.body));
        return new Response(null, {
          status: 201,
          headers: { location: `http://kc.local/admin/realms/viagem/users/${kcSub}` },
        });
      }
      if (url.endsWith(`/users/${kcSub}/execute-actions-email`) && init?.method === "PUT") {
        inviteCalled = true;
        userAlreadyInDbWhenInviteCalled = usersDb.some((u) => u.oidcSubject === kcSub);
        return new Response(null, { status: 204 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    try {
      const app = await buildTestApp();
      const res = await app.inject({
        method: "POST",
        url: "/users",
        headers: { authorization: "Bearer token" },
        payload: {
          name: "Cliente Convite",
          email: "cliente.convite@org1.test",
          role: "CUSTOMER",
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.inviteSent, true);
      assert.equal(createdPayload.credentials, undefined);
      assert.deepEqual(createdPayload.requiredActions, ["UPDATE_PASSWORD"]);
      assert.equal(inviteCalled, true);
      assert.equal(userAlreadyInDbWhenInviteCalled, true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("POST /users without password reports inviteSent=false and inviteError when invite email fails", async () => {
    env.KEYCLOAK_ADMIN_URL = "http://kc.local";
    env.KEYCLOAK_ADMIN_REALM = "viagem";
    env.KEYCLOAK_ADMIN_CLIENT_ID = "admin-cli";
    env.KEYCLOAK_ADMIN_CLIENT_SECRET = "secret";

    const originalFetch = globalThis.fetch;
    const kcSub = "kc-invite-fail-1";

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/protocol/openid-connect/token")) {
        return new Response(JSON.stringify({ access_token: "adm-tok" }), { status: 200 });
      }
      if (url.endsWith("/users") && init?.method === "POST") {
        return new Response(null, {
          status: 201,
          headers: { location: `http://kc.local/admin/realms/viagem/users/${kcSub}` },
        });
      }
      if (url.endsWith(`/users/${kcSub}/execute-actions-email`) && init?.method === "PUT") {
        return new Response("SMTP error", { status: 500 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    try {
      const app = await buildTestApp();
      const res = await app.inject({
        method: "POST",
        url: "/users",
        headers: { authorization: "Bearer token" },
        payload: {
          name: "Falha Convite",
          email: "falha.convite@org1.test",
          role: "DRIVER",
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.inviteSent, false);
      assert.ok(body.inviteError);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("POST /users/:id/resend-invite resends invite for same org and returns 404 for other org", async () => {
    env.KEYCLOAK_ADMIN_URL = "http://kc.local";
    env.KEYCLOAK_ADMIN_REALM = "viagem";
    env.KEYCLOAK_ADMIN_CLIENT_ID = "admin-cli";
    env.KEYCLOAK_ADMIN_CLIENT_SECRET = "secret";

    const originalFetch = globalThis.fetch;
    let resendCount = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/protocol/openid-connect/token")) {
        return new Response(JSON.stringify({ access_token: "adm-tok" }), { status: 200 });
      }
      if (url.includes("/users/kc-driver-1/execute-actions-email") && init?.method === "PUT") {
        resendCount += 1;
        return new Response(null, { status: 204 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    try {
      const app = await buildTestApp();
      const okRes = await app.inject({
        method: "POST",
        url: "/users/u-driver-1/resend-invite",
        headers: { authorization: "Bearer token" },
      });
      assert.equal(okRes.statusCode, 200);
      assert.equal(okRes.json().inviteSent, true);
      assert.equal(resendCount, 1);

      const crossOrgRes = await app.inject({
        method: "POST",
        url: "/users/u-other-org/resend-invite",
        headers: { authorization: "Bearer token" },
      });
      assert.equal(crossOrgRes.statusCode, 404);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
