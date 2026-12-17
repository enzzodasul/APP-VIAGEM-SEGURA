import { describe, it } from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import { MembershipRole, MembershipStatus } from "@prisma/client";
import { authPlugin } from "../src/plugins/auth.js";
import { orgContextPlugin } from "../src/plugins/orgContext.js";

describe("GET /me – Driver identity and Membership resolution", () => {
  async function buildMeApp(scenario: "active" | "missing_membership" | "inactive_membership") {
    const app = Fastify();
    const prismaMock: any = {
      user: {
        findUnique: async ({ where }: any) => {
          if (where.oidcSubject === "kc-driver-sub-1") {
            return { id: "internal-user-1", fullName: "Motorista Real", isActive: true };
          }
          return null;
        },
      },
      organization: {
        findUnique: async ({ where }: any) => {
          if (where.id === "org-1") {
            return { name: "Empresa Oficial" };
          }
          if (where.id === "org-2") {
            return { name: "Outra Empresa" };
          }
          return null;
        },
      },
      membership: {
        findFirst: async () => {
          if (scenario === "active") {
            return {
              organizationId: "org-1",
              role: MembershipRole.DRIVER,
              status: MembershipStatus.ACTIVE,
            };
          }
          if (scenario === "inactive_membership") {
            return {
              organizationId: "org-1",
              role: MembershipRole.DRIVER,
              status: MembershipStatus.SUSPENDED,
            };
          }
          return null;
        },
      },
    };

    app.decorate("prisma", prismaMock);
    app.decorate("verifyIdToken", async () => ({
      sub: "kc-driver-sub-1",
      email: "driver@org1.test",
      name: "Motorista Teste",
    }));
    await app.register(authPlugin);
    await app.register(orgContextPlugin);

    app.get("/me", async (request) => {
      const dbUser = await (app as any).prisma.user.findUnique({
        where: { oidcSubject: (request as any).user.sub },
        select: { fullName: true },
      });
      const orgRecord = await (app as any).prisma.organization.findUnique({
        where: { id: (request as any).org.id },
        select: { name: true },
      });
      return {
        user: { ...(request as any).user, name: dbUser?.fullName ?? null },
        organization: { ...(request as any).org, name: orgRecord?.name ?? null },
      };
    });

    return app;
  }

  it("returns 200 with real user.name, org.name and ignores client orgId param", async () => {
    const app = await buildMeApp("active");
    const res = await app.inject({
      method: "GET",
      url: "/me?orgId=org-2",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.user.sub, "kc-driver-sub-1");
    assert.equal(body.user.name, "Motorista Real");
    assert.equal(body.user.email, "driver@org1.test");
    assert.equal(body.organization.id, "org-1");
    assert.equal(body.organization.name, "Empresa Oficial");
    assert.equal(body.organization.role, MembershipRole.DRIVER);
  });

  it("returns 403 when Membership does not exist", async () => {
    const app = await buildMeApp("missing_membership");
    const res = await app.inject({
      method: "GET",
      url: "/me",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().message, "User has no active organization membership");
  });

  it("returns 403 when Membership is inactive", async () => {
    const app = await buildMeApp("inactive_membership");
    const res = await app.inject({
      method: "GET",
      url: "/me",
      headers: { authorization: "Bearer valid-token" },
    });
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().message, "User has no active organization membership");
  });
});
