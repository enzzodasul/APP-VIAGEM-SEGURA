import { FastifyPluginAsync } from "fastify";
import fp from "fastify-plugin";
import { Redis } from "ioredis";
import { env } from "../config/env.js";

declare module "fastify" {
  interface FastifyInstance {
    redis: Redis;
  }
}

const redisPluginAsync: FastifyPluginAsync = async (fastify) => {
  const redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    lazyConnect: true,
  });

  try {
    await redis.connect();
    fastify.log.info("Conexão com Redis estabelecida com sucesso.");
  } catch (err) {
    fastify.log.warn({ err }, "Aviso: Redis não disponível na inicialização inicial.");
  }

  fastify.decorate("redis", redis);

  fastify.addHook("onClose", async () => {
    fastify.log.info("Encerrando conexão com Redis...");
    await redis.quit();
  });
};

export const redisPlugin = fp(redisPluginAsync, {
  name: "redis",
});
