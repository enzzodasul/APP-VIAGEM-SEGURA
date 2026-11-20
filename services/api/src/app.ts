import Fastify, { FastifyError, FastifyInstance, FastifyServerOptions } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { env } from "./config/env.js";
import { healthRoutes } from "./modules/health/health.routes.js";
import { prismaPlugin } from "./plugins/prisma.js";
import { redisPlugin } from "./plugins/redis.js";

export interface BuildAppOptions extends FastifyServerOptions {
  enablePrisma?: boolean;
  enableRedis?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const { enablePrisma = true, enableRedis = true, ...fastifyOptions } = options;

  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      redact: ["req.headers.authorization", "req.headers.cookie"],
    },
    bodyLimit: 256 * 1024, // 256 KB
    requestTimeout: 15_000,
    ...fastifyOptions,
  });

  // Cabeçalhos de segurança HTTP
  await app.register(helmet, {
    contentSecurityPolicy: env.NODE_ENV === "production",
  });

  // CORS com suporte a allowlist
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || env.NODE_ENV !== "production") {
        cb(null, true);
        return;
      }
      const allowed = env.CORS_ORIGIN?.split(",") || [];
      if (allowed.includes(origin)) {
        cb(null, true);
      } else {
        cb(new Error("Origem não permitida por política de CORS"), false);
      }
    },
    credentials: true,
  });

  // Rate Limiting (100 requisições por minuto por IP)
  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute",
  });

  // Plugins de infraestrutura (banco e cache)
  if (enablePrisma) {
    await app.register(prismaPlugin);
  }

  if (enableRedis) {
    await app.register(redisPlugin);
  }

  // Módulos e rotas da aplicação
  await app.register(healthRoutes, { prefix: "/health" });

  // Tratamento centralizado de erros (ASVS: sem stack traces em produção)
  app.setErrorHandler((error: FastifyError, request, reply) => {
    request.log.error({ err: error }, "Falha no processamento da requisição");
    const statusCode = error.statusCode && error.statusCode < 500 ? error.statusCode : 500;
    return reply.code(statusCode).send({
      error: statusCode === 500 ? "INTERNAL_ERROR" : (error.code || "REQUEST_ERROR"),
      message: statusCode === 500 && env.NODE_ENV === "production" ? "Ocorreu um erro interno." : error.message,
    });
  });

  return app;
}
