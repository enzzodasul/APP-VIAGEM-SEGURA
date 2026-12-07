import { DeliveryStatus, MembershipRole, type PrismaClient } from "@prisma/client";

const TERMINAL_DELIVERY_STATUSES = new Set<DeliveryStatus>([
  DeliveryStatus.DELIVERED,
  DeliveryStatus.CANCELLED,
  DeliveryStatus.DELIVERY_FAILED,
]);

export class ChatDomainError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function assertChatParticipant(
  prisma: PrismaClient,
  params: {
    deliveryId: string;
    organizationId: string;
    userId: string;
    role: MembershipRole;
  },
) {
  const delivery = await prisma.delivery.findUnique({
    where: { id: params.deliveryId },
    select: {
      id: true,
      organizationId: true,
      status: true,
      customer: { select: { userId: true } },
      assignments: {
        where: { status: "ACCEPTED" },
        select: { driver: { select: { userId: true } } },
      },
    },
  });

  if (!delivery || delivery.organizationId !== params.organizationId) {
    throw new ChatDomainError(404, "NOT_FOUND", "Entrega não encontrada na organização.");
  }

  const isCustomerOwner = params.role === MembershipRole.CUSTOMER && delivery.customer.userId === params.userId;
  const isAssignedDriver =
    params.role === MembershipRole.DRIVER &&
    delivery.assignments.some((a) => a.driver.userId === params.userId);

  if (!isCustomerOwner && !isAssignedDriver) {
    throw new ChatDomainError(403, "FORBIDDEN", "Apenas o cliente proprietário e o entregador atribuído podem acessar este chat.");
  }

  return delivery;
}

export async function listDeliveryMessages(
  prisma: PrismaClient,
  params: {
    deliveryId: string;
    organizationId: string;
    userId: string;
    role: MembershipRole;
    cursor?: string;
    limit?: number;
  },
) {
  const delivery = await assertChatParticipant(prisma, params);
  const take = Math.min(Math.max(params.limit ?? 50, 1), 100);

  const rows = await prisma.deliveryMessage.findMany({
    where: { deliveryId: delivery.id, organizationId: delivery.organizationId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: take + 1,
    ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    select: {
      id: true,
      deliveryId: true,
      senderUserId: true,
      senderRole: true,
      content: true,
      createdAt: true,
    },
  });

  const hasMore = rows.length > take;
  const messages = hasMore ? rows.slice(0, take) : rows;
  const nextCursor = hasMore ? messages[messages.length - 1]?.id ?? null : null;

  return {
    deliveryStatus: delivery.status,
    isTerminal: TERMINAL_DELIVERY_STATUSES.has(delivery.status),
    messages,
    nextCursor,
  };
}

export async function sendDeliveryMessage(
  prisma: PrismaClient,
  params: {
    deliveryId: string;
    organizationId: string;
    userId: string;
    role: MembershipRole;
    content: string;
    idempotencyKey?: string;
  },
) {
  const delivery = await assertChatParticipant(prisma, params);

  if (TERMINAL_DELIVERY_STATUSES.has(delivery.status)) {
    throw new ChatDomainError(409, "DELIVERY_TERMINAL", "Não é possível enviar mensagens após o encerramento da entrega.");
  }

  const trimmed = params.content.trim();
  if (!trimmed) {
    throw new ChatDomainError(400, "BAD_REQUEST", "A mensagem não pode ser vazia.");
  }
  if (trimmed.length > 1000) {
    throw new ChatDomainError(400, "BAD_REQUEST", "A mensagem excede o limite de 1000 caracteres.");
  }

  const key = params.idempotencyKey?.trim() || undefined;
  if (key) {
    const existing = await prisma.deliveryMessage.findUnique({
      where: {
        deliveryId_senderUserId_idempotencyKey: {
          deliveryId: delivery.id,
          senderUserId: params.userId,
          idempotencyKey: key,
        },
      },
      select: {
        id: true,
        deliveryId: true,
        senderUserId: true,
        senderRole: true,
        content: true,
        createdAt: true,
      },
    });
    if (existing) {
      return { message: existing, deduplicated: true };
    }
  }

  const created = await prisma.deliveryMessage.create({
    data: {
      deliveryId: delivery.id,
      organizationId: delivery.organizationId,
      senderUserId: params.userId,
      senderRole: params.role,
      content: trimmed,
      idempotencyKey: key,
    },
    select: {
      id: true,
      deliveryId: true,
      senderUserId: true,
      senderRole: true,
      content: true,
      createdAt: true,
    },
  });

  return { message: created, deduplicated: false };
}
