import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { emitChatMessage } from "../../realtime/tracking.socket.js";
import { ChatDomainError, listDeliveryMessages, sendDeliveryMessage } from "./chat.service.js";

const sendMessageSchema = z.object({
  content: z.string().min(1).max(1000),
  idempotencyKey: z.string().min(1).max(128).optional(),
});

export const chatRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /deliveries/:deliveryId/messages
  fastify.get<{ Params: { deliveryId: string }; Querystring: { cursor?: string; limit?: string } }>(
    "/:deliveryId/messages",
    async (request, reply) => {
      const user = request.user;
      const org = request.org;
      if (!user || !org) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
      }

      try {
        const limit = request.query.limit ? Number(request.query.limit) : undefined;
        const result = await listDeliveryMessages(fastify.prisma, {
          deliveryId: request.params.deliveryId,
          organizationId: org.id,
          userId: user.sub,
          role: org.role,
          cursor: request.query.cursor,
          limit: Number.isFinite(limit) ? limit : undefined,
        });
        return reply.code(200).send(result);
      } catch (err) {
        if (err instanceof ChatDomainError) {
          return reply.code(err.statusCode).send({ error: err.code, message: err.message });
        }
        throw err;
      }
    },
  );

  // POST /deliveries/:deliveryId/messages
  fastify.post<{ Params: { deliveryId: string } }>("/:deliveryId/messages", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }

    const parsed = sendMessageSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "BAD_REQUEST", message: "Conteúdo da mensagem inválido." });
    }

    try {
      const result = await sendDeliveryMessage(fastify.prisma, {
        deliveryId: request.params.deliveryId,
        organizationId: org.id,
        userId: user.sub,
        role: org.role,
        content: parsed.data.content,
        idempotencyKey: parsed.data.idempotencyKey,
      });

      if (!result.deduplicated) {
        emitChatMessage(org.id, request.params.deliveryId, result.message);
      }

      return reply.code(result.deduplicated ? 200 : 201).send({ message: result.message });
    } catch (err) {
      if (err instanceof ChatDomainError) {
        return reply.code(err.statusCode).send({ error: err.code, message: err.message });
      }
      throw err;
    }
  });
};
