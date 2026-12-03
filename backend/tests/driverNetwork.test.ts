import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertConnectionParticipant,
  assertDriverCanRespond,
  DriverNetworkDomainError,
  validateNewConnectionRequest,
  type ConnectionRecord,
} from "../src/modules/driver-network/driver-network.service.js";

test("validateNewConnectionRequest: blocks self-connection", () => {
  assert.throws(
    () =>
      validateNewConnectionRequest({
        customerUserId: "usr-1",
        driverUserId: "usr-1",
        isPublicProfile: true,
        existing: null,
      }),
    (err: unknown) => err instanceof DriverNetworkDomainError && err.code === "SELF_CONNECTION_NOT_ALLOWED",
  );
});

test("validateNewConnectionRequest: blocks private profile when no existing connection", () => {
  assert.throws(
    () =>
      validateNewConnectionRequest({
        customerUserId: "usr-1",
        driverUserId: "usr-2",
        isPublicProfile: false,
        existing: null,
      }),
    (err: unknown) => err instanceof DriverNetworkDomainError && err.code === "DRIVER_NOT_FOUND",
  );
});

test("validateNewConnectionRequest: blocks duplicate PENDING or ACCEPTED connections", () => {
  const pending: ConnectionRecord = {
    id: "conn-1",
    customerUserId: "usr-1",
    driverProfileId: "drv-1",
    status: "PENDING",
    requestedById: "usr-1",
    blockedByUserId: null,
    respondedAt: null,
  };
  assert.throws(
    () =>
      validateNewConnectionRequest({
        customerUserId: "usr-1",
        driverUserId: "usr-2",
        isPublicProfile: true,
        existing: pending,
      }),
    (err: unknown) => err instanceof DriverNetworkDomainError && err.code === "CONNECTION_ALREADY_PENDING",
  );

  const accepted: ConnectionRecord = { ...pending, status: "ACCEPTED" };
  assert.throws(
    () =>
      validateNewConnectionRequest({
        customerUserId: "usr-1",
        driverUserId: "usr-2",
        isPublicProfile: true,
        existing: accepted,
      }),
    (err: unknown) => err instanceof DriverNetworkDomainError && err.code === "CONNECTION_ALREADY_ACCEPTED",
  );
});

test("validateNewConnectionRequest: blocks new requests when BLOCKED and enforces cooldown after REJECTED", () => {
  const blocked: ConnectionRecord = {
    id: "conn-1",
    customerUserId: "usr-1",
    driverProfileId: "drv-1",
    status: "BLOCKED",
    requestedById: "usr-1",
    blockedByUserId: "usr-2",
    respondedAt: new Date(),
  };
  assert.throws(
    () =>
      validateNewConnectionRequest({
        customerUserId: "usr-1",
        driverUserId: "usr-2",
        isPublicProfile: true,
        existing: blocked,
      }),
    (err: unknown) => err instanceof DriverNetworkDomainError && err.code === "CONNECTION_BLOCKED",
  );

  const rejectedRecent: ConnectionRecord = {
    ...blocked,
    status: "REJECTED",
    blockedByUserId: null,
    respondedAt: new Date(Date.now() - 60_000),
  };
  assert.throws(
    () =>
      validateNewConnectionRequest({
        customerUserId: "usr-1",
        driverUserId: "usr-2",
        isPublicProfile: true,
        existing: rejectedRecent,
      }),
    (err: unknown) => err instanceof DriverNetworkDomainError && err.code === "REJECTION_COOLDOWN_ACTIVE",
  );
});

test("assertConnectionParticipant & assertDriverCanRespond: enforce strict IDOR protection", () => {
  const conn: ConnectionRecord = {
    id: "conn-1",
    customerUserId: "cust-1",
    driverProfileId: "drv-1",
    status: "PENDING",
    requestedById: "cust-1",
    blockedByUserId: null,
    respondedAt: null,
  };

  // Terceiro não pode acessar
  assert.throws(
    () => assertConnectionParticipant(conn, "outsider-1", "drv-user-1"),
    (err: unknown) => err instanceof DriverNetworkDomainError && err.code === "FORBIDDEN",
  );

  // Cliente não pode aceitar a própria solicitação
  assert.throws(
    () => assertDriverCanRespond(conn, "cust-1", "drv-user-1"),
    (err: unknown) => err instanceof DriverNetworkDomainError && err.code === "FORBIDDEN",
  );

  // Motorista destinatário pode responder
  assert.doesNotThrow(() => assertDriverCanRespond(conn, "drv-user-1", "drv-user-1"));
});
