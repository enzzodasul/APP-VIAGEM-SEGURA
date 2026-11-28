// Declaration merging – add verifyIdToken to FastifyInstance
import "fastify";
import type { JWTPayload } from "jose";

declare module "fastify" {
  interface FastifyInstance {
    /**
     * Verify an OIDC token and return its payload.
     * Production uses the real OIDC verifier; tests may inject a stub.
     */
    verifyIdToken(token: string): Promise<JWTPayload>;
  }

  interface FastifyContextConfig {
    /**
     * Required ACL resource and action for this route.
     */
    access?: {
      resource: string;
      action: string;
    };
  }
}
