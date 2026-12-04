import { test } from "node:test";
import assert from "node:assert/strict";
import { MembershipRole } from "@prisma/client";
import {
  assertCanManageCommercialNetwork,
  assertDriverCanRespondCommercialInvite,
  CommercialNetworkDomainError,
  validateCommercialInviteCreation,
} from "../src/modules/commercial-network/commercial-network.service.js";

test("assertCanManageCommercialNetwork: allows OWNER, ADMIN, DISPATCHER and blocks DRIVER/CUSTOMER", () => {
  assert.doesNotThrow(() => assertCanManageCommercialNetwork(MembershipRole.OWNER));
  assert.doesNotThrow(() => assertCanManageCommercialNetwork(MembershipRole.ADMIN));
  assert.doesNotThrow(() => assertCanManageCommercialNetwork(MembershipRole.DISPATCHER));
  assert.throws(
    () => assertCanManageCommercialNetwork(MembershipRole.DRIVER),
    (err: unknown) => err instanceof CommercialNetworkDomainError && err.code === "FORBIDDEN",
  );
  assert.throws(
    () => assertCanManageCommercialNetwork(MembershipRole.CUSTOMER),
    (err: unknown) => err instanceof CommercialNetworkDomainError && err.code === "FORBIDDEN",
  );
});

test("validateCommercialInviteCreation: blocks BLOCKED, ACTIVE, and duplicate PENDING invites, allows REMOVED", () => {
  assert.doesNotThrow(() => validateCommercialInviteCreation({ memberStatus: null, hasPendingInvite: false }));
  assert.doesNotThrow(() => validateCommercialInviteCreation({ memberStatus: "REMOVED", hasPendingInvite: false }));

  assert.throws(
    () => validateCommercialInviteCreation({ memberStatus: "BLOCKED", hasPendingInvite: false }),
    (err: unknown) => err instanceof CommercialNetworkDomainError && err.code === "DRIVER_BLOCKED",
  );
  assert.throws(
    () => validateCommercialInviteCreation({ memberStatus: "ACTIVE", hasPendingInvite: false }),
    (err: unknown) => err instanceof CommercialNetworkDomainError && err.code === "ALREADY_ACTIVE_MEMBER",
  );
  assert.throws(
    () => validateCommercialInviteCreation({ memberStatus: null, hasPendingInvite: true }),
    (err: unknown) => err instanceof CommercialNetworkDomainError && err.code === "DUPLICATE_PENDING_INVITE",
  );
});

test("assertDriverCanRespondCommercialInvite: enforces ownership, PENDING state, and expiration", () => {
  const future = new Date(Date.now() + 60_000);
  const past = new Date(Date.now() - 60_000);

  assert.doesNotThrow(() =>
    assertDriverCanRespondCommercialInvite({
      inviteStatus: "PENDING",
      expiresAt: future,
      actorUserId: "drv-user-1",
      driverUserId: "drv-user-1",
    }),
  );

  // Outro usuário não pode aceitar
  assert.throws(
    () =>
      assertDriverCanRespondCommercialInvite({
        inviteStatus: "PENDING",
        expiresAt: future,
        actorUserId: "other-user",
        driverUserId: "drv-user-1",
      }),
    (err: unknown) => err instanceof CommercialNetworkDomainError && err.code === "FORBIDDEN",
  );

  // Convite recusado/revogado não pode ser aceito
  assert.throws(
    () =>
      assertDriverCanRespondCommercialInvite({
        inviteStatus: "REJECTED",
        expiresAt: future,
        actorUserId: "drv-user-1",
        driverUserId: "drv-user-1",
      }),
    (err: unknown) => err instanceof CommercialNetworkDomainError && err.code === "INVALID_INVITE_STATE",
  );

  // Convite expirado não pode ser aceito
  assert.throws(
    () =>
      assertDriverCanRespondCommercialInvite({
        inviteStatus: "PENDING",
        expiresAt: past,
        actorUserId: "drv-user-1",
        driverUserId: "drv-user-1",
      }),
    (err: unknown) => err instanceof CommercialNetworkDomainError && err.code === "INVITE_EXPIRED",
  );
});
