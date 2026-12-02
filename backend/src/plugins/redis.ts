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
  if (!env.REDIS_ENABLED) {
    fastify.log.info("Redis desabilitado via REDIS_ENABLED=false. Inicializando sem Redis.");
    fastify.decorate("redis", null);
    return;
  }

  const redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    lazyConnect: true,
    retryStrategy: () => null,
  });

  redis.on("error", (err) => {
    fastify.log.warn({ err: err.message }, "Erro na conexão com Redis.");
  });

  let connected = false;
  try {
    await redis.connect();
    connected = true;
    fastify.log.info("Conexão com Redis estabelecida com sucesso.");
  } catch (err) {
    fastify.log.warn({ err }, "Aviso: Redis não disponível na inicialização. Continuando sem Redis.");
    redis.disconnect();
  }

  // Decorate with null if not connected to avoid undefined errors
  fastify.decorate("redis", connected ? redis : null);

  fastify.addHook("onClose", async () => {
    if (connected) {
      fastify.log.info("Encerrando conexão com Redis...");
      await redis.quit().catch(() => redis.disconnect());
    }
  });
};

export const redisPlugin = fp(redisPluginAsync, {
  name: "redis",
});
