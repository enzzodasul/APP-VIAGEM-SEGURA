import { FastifyPluginAsync } from "fastify";

export const healthRoutes: FastifyPluginAsync = async (fastify) => {
  // Liveness probe: processo em execução
  fastify.get("/live", async () => {
    return {
      status: "ok",
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    };
  });

  // Readiness probe: verifica conectividade com PostgreSQL e Redis
  fastify.get("/ready", async (_request, reply) => {
    const checks: Record<string, "healthy" | "unhealthy" | "skipped"> = {
      database: "healthy",
      redis: "healthy",
    };

    let isReady = true;

    // Checa PostgreSQL via Prisma
    if (fastify.prisma) {
      try {
        await fastify.prisma.$queryRaw`SELECT 1`;
      } catch (err) {
        fastify.log.error({ err }, "Readiness check: falha na conexão com banco de dados");
        checks.database = "unhealthy";
        isReady = false;
      }
    } else {
      checks.database = "skipped";
    }

    // Checa Redis
    if (fastify.redis) {
      try {
        const pingResponse = await fastify.redis.ping();
        if (pingResponse !== "PONG") {
          checks.redis = "unhealthy";
          isReady = false;
        }
      } catch (err) {
        fastify.log.error({ err }, "Readiness check: falha na conexão com Redis");
        checks.redis = "unhealthy";
        isReady = false;
      }
    } else {
      checks.redis = "skipped";
    }

    const statusCode = isReady ? 200 : 503;
    return reply.code(statusCode).send({
      status: isReady ? "ready" : "not_ready",
      checks,
      timestamp: new Date().toISOString(),
    });
  });

  // Alias para compatibilidade
  fastify.get("/", async () => {
    return { status: "ok", service: "viagem-segura-api", version: "1.0.0" };
  });
};
