// Auth plugin sanity tests
import { test } from "node:test";
import assert from "node:assert/strict";

test("auth plugins are importable", async () => {
  const { authPlugin } = await import("../src/plugins/auth.js");
  const { orgContextPlugin } = await import("../src/plugins/orgContext.js");
  assert.ok(typeof authPlugin === "function");
  assert.ok(typeof orgContextPlugin === "function");
});

test("oidc module exports verifyIdToken and extractUserClaims", async () => {
  const { verifyIdToken, extractUserClaims } = await import("../src/plugins/oidc.js");
  assert.ok(typeof verifyIdToken === "function");
  assert.ok(typeof extractUserClaims === "function");
});

test("extractUserClaims extracts expected fields", async () => {
  const { extractUserClaims } = await import("../src/plugins/oidc.js");
  const claims = extractUserClaims({
    sub: "user-123",
    email: "u@example.com",
    email_verified: true,
    org: "org-abc",
  } as any);
  assert.equal(claims.sub, "user-123");
  assert.equal(claims.email, "u@example.com");
  assert.equal(claims.email_verified, true);
  assert.equal(claims.orgClaim, "org-abc");
});
