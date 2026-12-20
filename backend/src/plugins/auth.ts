// Fastify authentication plugin – OIDC JWT verification
// ---------------------------------------------------------------
// Registers a global `onRequest` hook that validates the Authorization
// header (Bearer <jwt>) on every request except public routes (/health).
// Valid claims are attached to `request.user`.
//
// Wrapped with fastify-plugin to break encapsulation so the hook
// and decorator are visible to all child contexts (route prefixes).
// ---------------------------------------------------------------

import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import fp from "fastify-plugin";
import { verifyIdToken as realVerifyIdToken, extractUserClaims } from "./oidc.js";
import { verifyOwnAccessToken } from "../modules/auth/ownAuth.service.js";

const authPluginAsync: FastifyPluginAsync = async (fastify) => {
  // If no verifier was injected by the caller (e.g. test harness),
  // decorate with own-auth HS256 verifier + OIDC fallback.
  if (!fastify.hasDecorator("verifyIdToken")) {
    fastify.decorate("verifyIdToken", async (token: string) => {
      try {
        return await verifyOwnAccessToken(token);
      } catch {
        return realVerifyIdToken(token);
      }
    });
  }

  fastify.addHook("onRequest", async (request: FastifyRequest, reply) => {
    // Public routes bypass auth
    const publicPrefixes = [
      "/health",
      "/public/",
      "/auth/register",
      "/auth/login",
      "/auth/refresh",
      "/auth/logout",
      "/auth/forgot-password",
      "/auth/reset-password",
      "/auth/verify-email",
    ];
    if (publicPrefixes.some((p) => request.raw.url?.startsWith(p))) {
      return;
    }

    const authHeader = request.headers["authorization"];
    if (!authHeader || typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
      reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing or invalid Authorization header" });
      return;
    }

    const token = authHeader.substring("Bearer ".length).trim();
    if (!token) {
      reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing or invalid Authorization header" });
      return;
    }

    try {
      const payload = await fastify.verifyIdToken(token);
      const user = extractUserClaims(payload);
      (request as any).user = user;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Invalid token";
      reply.code(401).send({ error: "UNAUTHORIZED", message });
    }
  });
};

export const authPlugin = fp(authPluginAsync, { name: "auth" });
