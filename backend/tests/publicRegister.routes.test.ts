import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import { MembershipRole, MembershipStatus } from "@prisma/client";
import { authPlugin } from "../src/plugins/auth.js";
import { publicRegisterRoutes } from "../src/modules/public/publicRegister.routes.js";
import { env } from "../src/config/env.js";

describe("Public registration routes – DRIVER and CUSTOMER", () => {
  const VALID_ORG_ID = "11111111-1111-4111-8111-111111111111";
  let usersDb: Array<{
    id: string;
    email: string;
    fullName: string;
    oidcSubject: string;
    isActive: boolean;
  }>;
  let membershipsDb: Array<{
    userId: string;
    organizationId: string;
    role: MembershipRole;
    status: MembershipStatus;
  }>;
  let driverProfilesDb: string[];
  let customerProfilesDb: string[];
  let orgExists = true;
  let orgIsActive = true;
  let failNextTransaction = false;

  beforeEach(() => {
    usersDb = [
      {
        id: "u-existing",
        email: "existente@org.test",
        fullName: "Existente",
        oidcSubject: "kc-existing",
        isActive: true,
      },
    ];
    membershipsDb = [];
    driverProfilesDb = [];
    customerProfilesDb = [];
    orgExists = true;
    orgIsActive = true;
    failNextTransaction = false;

    env.PUBLIC_SIGNUP_ORG_ID = VALID_ORG_ID;
    env.KEYCLOAK_ADMIN_URL = "http://kc.local";
    env.KEYCLOAK_ADMIN_REALM = "viagem";
    env.KEYCLOAK_ADMIN_CLIENT_ID = "admin-cli";
    env.KEYCLOAK_ADMIN_CLIENT_SECRET = "secret";
  });

  async function buildTestApp(redisMock?: any) {
    const app = Fastify();
    const prismaMock: any = {
      organization: {
        findUnique: async ({ where }: any) =>
          orgExists && where.id === VALID_ORG_ID ? { id: VALID_ORG_ID, isActive: orgIsActive } : null,
      },
      user: {
        findUnique: async ({ where }: any) =>
          usersDb.find((u) => u.email === where.email) ?? null,
        create: async ({ data }: any) => {
          const u = { id: `u-${usersDb.length + 1}`, ...data };
          usersDb.push(u);
          return u;
        },
      },
      membership: {
        create: async ({ data }: any) => {
          membershipsDb.push(data);
          return data;
        },
      },
      driverProfile: {
        create: async ({ data }: any) => {
          driverProfilesDb.push(data.userId);
          return data;
        },
      },
      customerProfile: {
        create: async ({ data }: any) => {
          customerProfilesDb.push(data.userId);
          return data;
        },
      },
      $transaction: async (fn: any) => {
        if (failNextTransaction) {
          throw new Error("Simulated DB failure");
        }
        return fn(prismaMock);
      },
    };

    app.decorate("prisma", prismaMock);
    if (redisMock !== undefined) {
      app.decorate("redis", redisMock);
    }
    await app.register(authPlugin);
    await app.register(publicRegisterRoutes, { prefix: "/public" });
    return app;
  }

  it("POST /public/register/driver creates DRIVER, Membership ACTIVE, DriverProfile and ignores body role", async () => {
    const originalFetch = globalThis.fetch;
    const kcSub = "kc-pub-driver-1";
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
        url: "/public/register/driver",
        payload: {
          name: "Motorista Público",
          email: "motorista.pub@org.test",
          password: "Password123!",
          confirmPassword: "Password123!",
          role: "ADMIN",
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.user.role, MembershipRole.DRIVER);
      const created = usersDb.find((u) => u.email === "motorista.pub@org.test");
      assert.ok(created);
      assert.equal(created.oidcSubject, kcSub);
      assert.equal(membershipsDb[0].role, MembershipRole.DRIVER);
      assert.equal(membershipsDb[0].status, MembershipStatus.ACTIVE);
      assert.equal(membershipsDb[0].organizationId, VALID_ORG_ID);
      assert.deepEqual(driverProfilesDb, [created.id]);
      assert.deepEqual(customerProfilesDb, []);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("POST /public/register/customer creates CUSTOMER, Membership ACTIVE and CustomerProfile", async () => {
    const originalFetch = globalThis.fetch;
    const kcSub = "kc-pub-customer-1";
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
        url: "/public/register/customer",
        payload: {
          name: "Cliente Público",
          email: "cliente.pub@org.test",
          password: "Password123!",
          confirmPassword: "Password123!",
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.user.role, MembershipRole.CUSTOMER);
      const created = usersDb.find((u) => u.email === "cliente.pub@org.test");
      assert.ok(created);
      assert.equal(created.oidcSubject, kcSub);
      assert.deepEqual(customerProfilesDb, [created.id]);
      assert.deepEqual(driverProfilesDb, []);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("POST /public/register/driver rejects mismatched password confirmation (400) and duplicate email (409)", async () => {
    const app = await buildTestApp();
    const mismatchRes = await app.inject({
      method: "POST",
      url: "/public/register/driver",
      payload: {
        name: "Teste",
        email: "novo@org.test",
        password: "Password123!",
        confirmPassword: "DifferentPassword!",
      },
    });
    assert.equal(mismatchRes.statusCode, 400);

    const dupRes = await app.inject({
      method: "POST",
      url: "/public/register/driver",
      payload: {
        name: "Duplicado",
        email: "existente@org.test",
        password: "Password123!",
        confirmPassword: "Password123!",
      },
    });
    assert.equal(dupRes.statusCode, 409);
  });

  it("POST /public/register/driver returns 503 when PUBLIC_SIGNUP_ORG_ID is missing or org not found", async () => {
    const app = await buildTestApp();
    env.PUBLIC_SIGNUP_ORG_ID = undefined;
    const missingRes = await app.inject({
      method: "POST",
      url: "/public/register/driver",
      payload: {
        name: "Teste",
        email: "novo@org.test",
        password: "Password123!",
        confirmPassword: "Password123!",
      },
    });
    assert.equal(missingRes.statusCode, 503);

    env.PUBLIC_SIGNUP_ORG_ID = VALID_ORG_ID;
    orgExists = false;
    const notFoundRes = await app.inject({
      method: "POST",
      url: "/public/register/driver",
      payload: {
        name: "Teste",
        email: "novo@org.test",
        password: "Password123!",
        confirmPassword: "Password123!",
      },
    });
    assert.equal(notFoundRes.statusCode, 503);
  });

  it("POST /public/register/driver compensates Keycloak user when PostgreSQL transaction fails", async () => {
    const originalFetch = globalThis.fetch;
    const kcSub = "kc-pub-rollback-1";
    let deleted = false;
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
        deleted = true;
        return new Response(null, { status: 204 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    try {
      const app = await buildTestApp();
      failNextTransaction = true;
      const res = await app.inject({
        method: "POST",
        url: "/public/register/driver",
        payload: {
          name: "Falha DB",
          email: "falha.pub@org.test",
          password: "Password123!",
          confirmPassword: "Password123!",
        },
      });
      assert.equal(res.statusCode, 500);
      assert.equal(deleted, true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("POST /public/register/driver returns 503 when organization is inactive", async () => {
    orgIsActive = false;
    const app = await buildTestApp();
    const res = await app.inject({
      method: "POST",
      url: "/public/register/driver",
      payload: {
        name: "Teste Inativo",
        email: "inativo@org.test",
        password: "Password123!",
        confirmPassword: "Password123!",
      },
    });
    assert.equal(res.statusCode, 503);
  });

  it("Redis rate limit is shared across simulated instances and fails closed on Redis error", async () => {
    const store = new Map<string, number>();
    const sharedRedis = {
      incr: async (key: string) => {
        const next = (store.get(key) ?? 0) + 1;
        store.set(key, next);
        return next;
      },
      expire: async () => 1,
    };

    const app1 = await buildTestApp(sharedRedis);
    const app2 = await buildTestApp(sharedRedis);

    for (let i = 0; i < 15; i += 1) {
      const targetApp = i % 2 === 0 ? app1 : app2;
      const res = await targetApp.inject({
        method: "POST",
        url: "/public/register/driver",
        payload: {
          name: "Teste",
          email: "existente@org.test",
          password: "Password123!",
          confirmPassword: "Password123!",
        },
      });
      assert.equal(res.statusCode, 409);
    }

    const blockedRes = await app2.inject({
      method: "POST",
      url: "/public/register/customer",
      payload: {
        name: "Teste",
        email: "existente@org.test",
        password: "Password123!",
        confirmPassword: "Password123!",
      },
    });
    assert.equal(blockedRes.statusCode, 429);

    const brokenRedis = {
      incr: async () => {
        throw new Error("Redis connection lost");
      },
      expire: async () => 1,
    };
    const appBroken = await buildTestApp(brokenRedis);
    const unavailableRes = await appBroken.inject({
      method: "POST",
      url: "/public/register/driver",
      payload: {
        name: "Teste",
        email: "existente@org.test",
        password: "Password123!",
        confirmPassword: "Password123!",
      },
    });
    assert.equal(unavailableRes.statusCode, 503);
  });
});
