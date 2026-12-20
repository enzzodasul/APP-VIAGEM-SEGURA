import Fastify, { FastifyError, FastifyInstance, FastifyServerOptions } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { env } from "./config/env.js";
import { authPlugin } from "./plugins/auth.js";
import { orgContextPlugin } from "./plugins/orgContext.js";
import { prismaPlugin } from "./plugins/prisma.js";
import { redisPlugin } from "./plugins/redis.js";
import { healthRoutes } from "./modules/health/health.routes.js";
import { deliveryRoutes } from "./modules/delivery/delivery.routes.js";
import { trackingRoutes } from "./modules/tracking/tracking.routes.js";
import { driverProfileRoutes } from "./modules/driver-profile/driver-profile.routes.js";
import { driverNetworkRoutes } from "./modules/driver-network/driver-network.routes.js";
import { driverInvitesRoutes } from "./modules/driver-invites/driver-invites.routes.js";
import { chatRoutes } from "./modules/chat/chat.routes.js";
import { commercialNetworkRoutes } from "./modules/commercial-network/commercial-network.routes.js";
import { serviceRequestsRoutes } from "./modules/service-requests/service-requests.routes.js";
import { usersRoutes } from "./modules/users/users.routes.js";
import { publicRegisterRoutes } from "./modules/public/publicRegister.routes.js";
import { bootstrapOwnerRoutes } from "./modules/onboarding/bootstrapOwner.routes.js";
import { ownAuthRoutes } from "./modules/auth/ownAuth.routes.js";
import { aclPlugin } from "./plugins/acl.js";

export interface BuildAppOptions extends FastifyServerOptions {
  enablePrisma?: boolean;
  enableRedis?: boolean;
  /** Optional verifier for tests – if omitted the authPlugin uses the real OIDC verifier. */
  verifyIdToken?: (token: string) => Promise<Record<string, unknown>>;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const { enablePrisma = true, enableRedis = true, verifyIdToken, ...fastifyOptions } = options;

  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      redact: ["req.headers.authorization", "req.headers.cookie"],
    },
    bodyLimit: 256 * 1024, // 256 KB
    requestTimeout: 15_000,
    ...fastifyOptions,
  });

  // If a custom verifier is supplied (e.g. in tests), decorate before plugins.
  if (verifyIdToken) {
    app.decorate("verifyIdToken", verifyIdToken);
  }

  // Security headers
  await app.register(helmet, {
    contentSecurityPolicy: env.NODE_ENV === "production",
  });

  // CORS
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

  // Rate limiting
  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute",
  });

  // Infrastructure plugins
  if (enablePrisma) {
    await app.register(prismaPlugin);
  }

  if (enableRedis) {
    await app.register(redisPlugin);
  }

  // Auth → org context → ACL (order matters)
  await app.register(authPlugin);
  await app.register(orgContextPlugin);
  await app.register(aclPlugin);

  // Routes
  await app.register(healthRoutes, { prefix: "/health" });
  await app.register(deliveryRoutes, { prefix: "/delivery" });
  app.register(trackingRoutes, { prefix: "/tracking" });
  await app.register(driverProfileRoutes, { prefix: "/driver-profile" });
  await app.register(driverNetworkRoutes, { prefix: "/driver-network" });
  await app.register(driverInvitesRoutes, { prefix: "/driver-invites" });
  await app.register(chatRoutes, { prefix: "/deliveries" });
  await app.register(commercialNetworkRoutes, { prefix: "/commercial-network" });
  await app.register(serviceRequestsRoutes, { prefix: "/service-requests" });
  await app.register(usersRoutes, { prefix: "/users" });
  await app.register(publicRegisterRoutes, { prefix: "/public" });
  await app.register(ownAuthRoutes, { prefix: "/auth" });
  await app.register(bootstrapOwnerRoutes);

  // Authenticated session context endpoint
  app.get("/me", async (request, reply) => {
    if (!request.user || !request.org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing authentication context" });
    }
    const [dbUser, orgRecord] = await Promise.all([
      app.prisma.user.findUnique({
        where: { oidcSubject: request.user.sub },
        select: { fullName: true },
      }),
      app.prisma.organization?.findUnique
        ? app.prisma.organization.findUnique({
            where: { id: request.org.id },
            select: { name: true },
          })
        : Promise.resolve(null),
    ]);
    return reply.code(200).send({
      user: {
        sub: request.user.sub,
        name: dbUser?.fullName ?? null,
        email: request.user.email ?? null,
        emailVerified: request.user.email_verified ?? false,
      },
      org: {
        ...request.org,
        name: orgRecord?.name ?? null,
      },
    });
  });

  // Centralised error handler
  app.setErrorHandler((error: FastifyError, request, reply) => {
    request.log.error({ err: error }, "Falha no processamento da requisição");
    const statusCode = error.statusCode && error.statusCode < 500 ? error.statusCode : 500;
    return reply.code(statusCode).send({
      error: statusCode === 500 ? "INTERNAL_ERROR" : (error.code || "REQUEST_ERROR"),
      message: statusCode === 500 && env.NODE_ENV === "production"
        ? "Ocorreu um erro interno."
        : error.message,
    });
  });

  return app;
}
