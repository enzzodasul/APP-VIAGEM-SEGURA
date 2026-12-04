import { test } from "node:test";
import assert from "node:assert/strict";
import { CommercialInviteStatus, CommercialMemberStatus } from "@prisma/client";

test("CommercialNetwork enums: expose expected lifecycle statuses", () => {
  assert.deepEqual(Object.values(CommercialMemberStatus), ["ACTIVE", "REMOVED", "BLOCKED"]);
  assert.deepEqual(Object.values(CommercialInviteStatus), [
    "PENDING",
    "ACCEPTED",
    "REJECTED",
    "REVOKED",
    "EXPIRED",
  ]);
});
