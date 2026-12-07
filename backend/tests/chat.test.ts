import test from "node:test";
import assert from "node:assert/strict";
import { DeliveryStatus, MembershipRole } from "@prisma/client";
import {
  assertChatParticipant,
  ChatDomainError,
  listDeliveryMessages,
  sendDeliveryMessage,
} from "../src/modules/chat/chat.service.js";

function makePrismaStub(overrides: Record<string, unknown> = {}) {
  const messages: Array<Record<string, unknown>> = [];
  return {
    delivery: {
      findUnique: async () => ({
        id: "del-1",
        organizationId: "org-1",
        status: DeliveryStatus.IN_TRANSIT,
        customer: { userId: "cust-1" },
        assignments: [{ driver: { userId: "drv-1" } }],
      }),
    },
    deliveryMessage: {
      findMany: async () => messages,
      findUnique: async ({ where }: { where: { deliveryId_senderUserId_idempotencyKey: { idempotencyKey: string } } }) =>
        messages.find((m) => m.idempotencyKey === where.deliveryId_senderUserId_idempotencyKey.idempotencyKey) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const created = { id: `msg-${messages.length + 1}`, createdAt: new Date(), ...data };
        messages.push(created);
        return created;
      },
    },
    ...overrides,
  } as any;
}

test("chat: allows CUSTOMER owner and assigned DRIVER, blocks ADMIN and unassigned users", async () => {
  const prisma = makePrismaStub();
  await assertChatParticipant(prisma, {
    deliveryId: "del-1",
    organizationId: "org-1",
    userId: "cust-1",
    role: MembershipRole.CUSTOMER,
  });
  await assertChatParticipant(prisma, {
    deliveryId: "del-1",
    organizationId: "org-1",
    userId: "drv-1",
    role: MembershipRole.DRIVER,
  });

  await assert.rejects(
    () =>
      assertChatParticipant(prisma, {
        deliveryId: "del-1",
        organizationId: "org-1",
        userId: "admin-1",
        role: MembershipRole.ADMIN,
      }),
    (err: unknown) => err instanceof ChatDomainError && err.statusCode === 403,
  );

  await assert.rejects(
    () =>
      assertChatParticipant(prisma, {
        deliveryId: "del-1",
        organizationId: "org-2",
        userId: "cust-1",
        role: MembershipRole.CUSTOMER,
      }),
    (err: unknown) => err instanceof ChatDomainError && err.statusCode === 404,
  );
});

test("chat: validates empty/oversized content, idempotency, and terminal delivery block", async () => {
  const prisma = makePrismaStub();
  await assert.rejects(
    () =>
      sendDeliveryMessage(prisma, {
        deliveryId: "del-1",
        organizationId: "org-1",
        userId: "cust-1",
        role: MembershipRole.CUSTOMER,
        content: "   ",
      }),
    (err: unknown) => err instanceof ChatDomainError && err.statusCode === 400,
  );

  await assert.rejects(
    () =>
      sendDeliveryMessage(prisma, {
        deliveryId: "del-1",
        organizationId: "org-1",
        userId: "cust-1",
        role: MembershipRole.CUSTOMER,
        content: "a".repeat(1001),
      }),
    (err: unknown) => err instanceof ChatDomainError && err.statusCode === 400,
  );

  const first = await sendDeliveryMessage(prisma, {
    deliveryId: "del-1",
    organizationId: "org-1",
    userId: "cust-1",
    role: MembershipRole.CUSTOMER,
    content: "Olá motorista",
    idempotencyKey: "key-1",
  });
  assert.equal(first.deduplicated, false);

  const dup = await sendDeliveryMessage(prisma, {
    deliveryId: "del-1",
    organizationId: "org-1",
    userId: "cust-1",
    role: MembershipRole.CUSTOMER,
    content: "Olá motorista",
    idempotencyKey: "key-1",
  });
  assert.equal(dup.deduplicated, true);
  assert.equal(dup.message.id, first.message.id);

  const terminalPrisma = makePrismaStub({
    delivery: {
      findUnique: async () => ({
        id: "del-1",
        organizationId: "org-1",
        status: DeliveryStatus.DELIVERED,
        customer: { userId: "cust-1" },
        assignments: [{ driver: { userId: "drv-1" } }],
      }),
    },
  });

  await assert.rejects(
    () =>
      sendDeliveryMessage(terminalPrisma, {
        deliveryId: "del-1",
        organizationId: "org-1",
        userId: "cust-1",
        role: MembershipRole.CUSTOMER,
        content: "Após entrega",
      }),
    (err: unknown) => err instanceof ChatDomainError && err.statusCode === 409,
  );

  const hist = await listDeliveryMessages(terminalPrisma, {
    deliveryId: "del-1",
    organizationId: "org-1",
    userId: "cust-1",
    role: MembershipRole.CUSTOMER,
  });
  assert.equal(hist.isTerminal, true);
});
