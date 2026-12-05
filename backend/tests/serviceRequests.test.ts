import { test } from "node:test";
import assert from "node:assert/strict";
import { MembershipRole, ServiceRequestStatus } from "@prisma/client";
import {
  assertDriverCanRespondServiceRequest,
  assertRequesterCanCancelServiceRequest,
  ServiceRequestDomainError,
} from "../src/modules/service-requests/service-requests.service.js";

test("assertDriverCanRespondServiceRequest: enforces ownership, PENDING state, and expiration", () => {
  const future = new Date(Date.now() + 60_000);
  const past = new Date(Date.now() - 60_000);

  assert.doesNotThrow(() =>
    assertDriverCanRespondServiceRequest({
      status: ServiceRequestStatus.PENDING,
      expiresAt: future,
      actorUserId: "drv-1",
      driverUserId: "drv-1",
    }),
  );

  assert.throws(
    () =>
      assertDriverCanRespondServiceRequest({
        status: ServiceRequestStatus.PENDING,
        expiresAt: future,
        actorUserId: "other",
        driverUserId: "drv-1",
      }),
    (err: unknown) => err instanceof ServiceRequestDomainError && err.code === "FORBIDDEN",
  );

  assert.throws(
    () =>
      assertDriverCanRespondServiceRequest({
        status: ServiceRequestStatus.ACCEPTED,
        expiresAt: future,
        actorUserId: "drv-1",
        driverUserId: "drv-1",
      }),
    (err: unknown) => err instanceof ServiceRequestDomainError && err.code === "REQUEST_ALREADY_RESPONDED",
  );

  assert.throws(
    () =>
      assertDriverCanRespondServiceRequest({
        status: ServiceRequestStatus.PENDING,
        expiresAt: past,
        actorUserId: "drv-1",
        driverUserId: "drv-1",
      }),
    (err: unknown) => err instanceof ServiceRequestDomainError && err.code === "REQUEST_EXPIRED",
  );
});

test("assertRequesterCanCancelServiceRequest: allows requester or org manager on PENDING only", () => {
  assert.doesNotThrow(() =>
    assertRequesterCanCancelServiceRequest({
      status: ServiceRequestStatus.PENDING,
      requesterUserId: "cust-1",
      actorUserId: "cust-1",
      actorRole: MembershipRole.CUSTOMER,
      requestOrgId: "org-a",
      actorOrgId: "org-a",
    }),
  );

  assert.throws(
    () =>
      assertRequesterCanCancelServiceRequest({
        status: ServiceRequestStatus.PENDING,
        requesterUserId: "cust-1",
        actorUserId: "outsider",
        actorRole: MembershipRole.CUSTOMER,
        requestOrgId: "org-a",
        actorOrgId: "org-a",
      }),
    (err: unknown) => err instanceof ServiceRequestDomainError && err.code === "FORBIDDEN",
  );

  assert.throws(
    () =>
      assertRequesterCanCancelServiceRequest({
        status: ServiceRequestStatus.ACCEPTED,
        requesterUserId: "cust-1",
        actorUserId: "cust-1",
        actorRole: MembershipRole.CUSTOMER,
        requestOrgId: "org-a",
        actorOrgId: "org-a",
      }),
    (err: unknown) => err instanceof ServiceRequestDomainError && err.code === "REQUEST_ALREADY_RESPONDED",
  );
});
