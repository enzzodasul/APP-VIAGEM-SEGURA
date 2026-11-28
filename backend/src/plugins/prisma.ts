import { FastifyPluginAsync } from "fastify";
import fp from "fastify-plugin";
import { PrismaClient } from "@prisma/client";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
  }
}

const prismaPluginAsync: FastifyPluginAsync = async (fastify) => {
  const prisma = new PrismaClient({
    log: fastify.log.level === "debug" ? ["query", "error", "warn"] : ["error"],
  });

  fastify.decorate("prisma", prisma);

  fastify.addHook("onClose", async () => {
    fastify.log.info("Desconectando Prisma Client...");
    await prisma.$disconnect();
  });
};

export const prismaPlugin = fp(prismaPluginAsync, {
  name: "prisma",
});
