import { FastifyPluginAsync } from "fastify";
import fp from "fastify-plugin";
import { Redis } from "ioredis";
import { env } from "../config/env.js";

declare module "fastify" {
  interface FastifyInstance {
    redis: Redis | null;
  }
}

const redisPluginAsync: FastifyPluginAsync = async (fastify) => {
  const redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    lazyConnect: true,
  });

  let connected = false;
  try {
    await redis.connect();
    connected = true;
    fastify.log.info("Conexão com Redis estabelecida com sucesso.");
  } catch (err) {
    fastify.log.warn({ err }, "Aviso: Redis não disponível na inicialização inicial.");
  }

  // Decorate with null if not connected to avoid undefined errors
  fastify.decorate("redis", connected ? redis : null);

  fastify.addHook("onClose", async () => {
    if (connected) {
      fastify.log.info("Encerrando conexão com Redis...");
      await redis.quit();
    }
  });
};

export const redisPlugin = fp(redisPluginAsync, {
  name: "redis",
});
