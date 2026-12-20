process.env.NODE_ENV = "test";
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../src/app.js";

function createInMemoryPrisma() {
  const users: any[] = [];
  const sessions: any[] = [];
  const tokens: any[] = [];
  const memberships: any[] = [];
  const orgs: any[] = [];

  const prisma: any = {
    user: {
      findUnique: async ({ where }: any) => {
        if (where.email) return users.find((u) => u.email === where.email) ?? null;
        if (where.id) return users.find((u) => u.id === where.id) ?? null;
        if (where.oidcSubject) return users.find((u) => u.oidcSubject === where.oidcSubject) ?? null;
        return null;
      },
      create: async ({ data }: any) => {
        const user = {
          id: `user-${users.length + 1}`,
          fullName: null,
          emailVerifiedAt: null,
          ...data,
        };
        users.push(user);
        return user;
      },
      update: async ({ where, data }: any) => {
        const idx = users.findIndex((u) => u.id === where.id);
        if (idx === -1) throw new Error("User not found");
        users[idx] = { ...users[idx], ...data };
        return users[idx];
      },
    },
    authSession: {
      create: async ({ data }: any) => {
        const s = { id: `sess-${sessions.length + 1}`, revokedAt: null, ...data };
        sessions.push(s);
        return s;
      },
      findUnique: async ({ where, include }: any) => {
        const s = sessions.find((item) => item.refreshTokenHash === where.refreshTokenHash);
        if (!s) return null;
        if (include?.user) {
          return { ...s, user: users.find((u) => u.id === s.userId) ?? null };
        }
        return s;
      },
      update: async ({ where, data }: any) => {
        const idx = sessions.findIndex((s) => s.id === where.id);
        if (idx === -1) throw new Error("Session not found");
        sessions[idx] = { ...sessions[idx], ...data };
        return sessions[idx];
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (let i = 0; i < sessions.length; i++) {
          const s = sessions[i];
          const matchHash = where.refreshTokenHash ? s.refreshTokenHash === where.refreshTokenHash : true;
          const matchUser = where.userId ? s.userId === where.userId : true;
          const matchRevoked = where.revokedAt === null ? s.revokedAt === null : true;
          if (matchHash && matchUser && matchRevoked) {
            sessions[i] = { ...s, ...data };
            count++;
          }
        }
        return { count };
      },
    },
    authToken: {
      create: async ({ data }: any) => {
        const t = { id: `tok-${tokens.length + 1}`, usedAt: null, ...data };
        tokens.push(t);
        return t;
      },
      findUnique: async ({ where }: any) => {
        return tokens.find((t) => t.tokenHash === where.tokenHash) ?? null;
      },
      update: async ({ where, data }: any) => {
        const idx = tokens.findIndex((t) => t.id === where.id);
        if (idx === -1) throw new Error("Token not found");
        tokens[idx] = { ...tokens[idx], ...data };
        return tokens[idx];
      },
    },
    membership: {
      findFirst: async ({ where }: any) => {
        return memberships.find((m) => m.userId === where.userId && m.status === where.status) ?? null;
      },
    },
    organization: {
      findUnique: async ({ where }: any) => {
        return orgs.find((o) => o.id === where.id) ?? null;
      },
    },
    $transaction: async (ops: any[]) => {
      return Promise.all(ops);
    },
  };

  return { prisma, users, sessions, tokens };
}

describe("Own Auth Routes", () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeEach(async () => {
    const { prisma } = createInMemoryPrisma();
    app = await buildApp({ enablePrisma: false, enableRedis: false });
    app.decorate("prisma", prisma);
  });

  it("registers a new user, rejects duplicate email, and logs in", async () => {
    const reg = await app.inject({
      method: "POST",
      url: "/auth/register",
      payload: {
        email: "Owner@Example.com",
        password: "StrongPassword123!",
        name: "Owner Test",
      },
    });
    assert.equal(reg.statusCode, 201);
    const regBody = reg.json();
    assert.equal(regBody.user.email, "owner@example.com");
    assert.ok(regBody.accessToken);
    assert.ok(regBody.refreshToken);

    const dup = await app.inject({
      method: "POST",
      url: "/auth/register",
      payload: {
        email: "owner@example.com",
        password: "StrongPassword123!",
        name: "Owner Dup",
      },
    });
    assert.equal(dup.statusCode, 409);

    const badLogin = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: {
        email: "owner@example.com",
        password: "WrongPassword",
      },
    });
    assert.equal(badLogin.statusCode, 401);

    const okLogin = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: {
        email: "owner@example.com",
        password: "StrongPassword123!",
      },
    });
    assert.equal(okLogin.statusCode, 200);
    assert.ok(okLogin.json().accessToken);
  });

  it("rotates refresh tokens and rejects reused or logged-out tokens", async () => {
    const reg = await app.inject({
      method: "POST",
      url: "/auth/register",
      payload: {
        email: "refresh@example.com",
        password: "StrongPassword123!",
        name: "Refresh User",
      },
    });
    const { refreshToken } = reg.json();

    const refreshed = await app.inject({
      method: "POST",
      url: "/auth/refresh",
      payload: { refreshToken },
    });
    assert.equal(refreshed.statusCode, 200);
    const newRefresh = refreshed.json().refreshToken;
    assert.ok(newRefresh);
    assert.notEqual(newRefresh, refreshToken);

    // Reusing old refresh token must fail
    const reused = await app.inject({
      method: "POST",
      url: "/auth/refresh",
      payload: { refreshToken },
    });
    assert.equal(reused.statusCode, 401);

    // Logout revokes new refresh token
    const logout = await app.inject({
      method: "POST",
      url: "/auth/logout",
      payload: { refreshToken: newRefresh },
    });
    assert.equal(logout.statusCode, 200);

    const afterLogout = await app.inject({
      method: "POST",
      url: "/auth/refresh",
      payload: { refreshToken: newRefresh },
    });
    assert.equal(afterLogout.statusCode, 401);
  });

  it("supports forgot-password, reset-password, and verify-email", async () => {
    const reg = await app.inject({
      method: "POST",
      url: "/auth/register",
      payload: {
        email: "reset@example.com",
        password: "OldPassword123!",
        name: "Reset User",
      },
    });
    const { verificationToken } = reg.json();

    const verifyRes = await app.inject({
      method: "POST",
      url: "/auth/verify-email",
      payload: { token: verificationToken },
    });
    assert.equal(verifyRes.statusCode, 200);

    const forgotUnknown = await app.inject({
      method: "POST",
      url: "/auth/forgot-password",
      payload: { email: "nonexistent@example.com" },
    });
    assert.equal(forgotUnknown.statusCode, 200);

    const forgotKnown = await app.inject({
      method: "POST",
      url: "/auth/forgot-password",
      payload: { email: "reset@example.com" },
    });
    assert.equal(forgotKnown.statusCode, 200);
    const { resetToken } = forgotKnown.json();
    assert.ok(resetToken);

    const resetRes = await app.inject({
      method: "POST",
      url: "/auth/reset-password",
      payload: { token: resetToken, newPassword: "NewPassword123!" },
    });
    assert.equal(resetRes.statusCode, 200);

    const oldLogin = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: "reset@example.com", password: "OldPassword123!" },
    });
    assert.equal(oldLogin.statusCode, 401);

    const newLogin = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: "reset@example.com", password: "NewPassword123!" },
    });
    assert.equal(newLogin.statusCode, 200);
  });
});
