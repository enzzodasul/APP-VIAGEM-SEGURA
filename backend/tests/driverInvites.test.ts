import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertInviteUsable,
  buildInviteShareUrl,
  deriveInviteStatus,
  DriverInviteDomainError,
  generateInviteCode,
  generateInviteTokenAndHash,
  hashInviteToken,
  type DriverInviteEntity,
} from "../src/modules/driver-invites/driver-invites.service.js";

test("generateInviteTokenAndHash: creates unique cryptographic tokens and deterministic SHA-256 hashes", () => {
  const a = generateInviteTokenAndHash();
  const b = generateInviteTokenAndHash();
  assert.notEqual(a.token, b.token);
  assert.notEqual(a.tokenHash, b.tokenHash);
  assert.equal(hashInviteToken(a.token), a.tokenHash);
  assert.equal(a.tokenHash.length, 64);
});

test("generateInviteCode: generates INV- prefixed uppercase codes", () => {
  const code = generateInviteCode();
  assert.ok(code.startsWith("INV-"));
  assert.equal(code.length, 12);
});

test("deriveInviteStatus & assertInviteUsable: handles ACTIVE, EXPIRED, REVOKED, and EXHAUSTED", () => {
  const future = new Date(Date.now() + 60_000);
  const past = new Date(Date.now() - 60_000);

  const active: DriverInviteEntity = {
    id: "inv-1",
    driverProfileId: "drv-1",
    inviteCode: "INV-12345678",
    expiresAt: future,
    revokedAt: null,
    maxUses: 5,
    usedCount: 2,
  };
  assert.equal(deriveInviteStatus(active), "ACTIVE");
  assert.doesNotThrow(() => assertInviteUsable(active));

  const expired: DriverInviteEntity = { ...active, expiresAt: past };
  assert.equal(deriveInviteStatus(expired), "EXPIRED");
  assert.throws(
    () => assertInviteUsable(expired),
    (err: unknown) => err instanceof DriverInviteDomainError && err.code === "INVITE_EXPIRED",
  );

  const revoked: DriverInviteEntity = { ...active, revokedAt: new Date() };
  assert.equal(deriveInviteStatus(revoked), "REVOKED");
  assert.throws(
    () => assertInviteUsable(revoked),
    (err: unknown) => err instanceof DriverInviteDomainError && err.code === "INVITE_REVOKED",
  );

  const exhausted: DriverInviteEntity = { ...active, usedCount: 5 };
  assert.equal(deriveInviteStatus(exhausted), "EXHAUSTED");
  assert.throws(
    () => assertInviteUsable(exhausted),
    (err: unknown) => err instanceof DriverInviteDomainError && err.code === "INVITE_EXHAUSTED",
  );
});

test("buildInviteShareUrl: builds clean URL without trailing slash", () => {
  assert.equal(buildInviteShareUrl("abc_123", "http://localhost:5175/"), "http://localhost:5175/invite/abc_123");
});
