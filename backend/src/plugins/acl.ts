// Access Control List (ACL) plugin for Fastify
// ---------------------------------------------------------------
// Reads the route's `config.access` (set at route definition time)
// to determine the required permission, then checks the user's role.
// Uses `preHandler` hook — the access requirement comes from route
// config, NOT from the request object, so ordering is not an issue.
//
// Wrapped with fastify-plugin so the hook applies globally.
// ---------------------------------------------------------------

import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import fp from "fastify-plugin";
import { MembershipRole } from "@prisma/client";

/**
 * Permission matrix – role → allowed { resource, action } pairs.
 */
const permissionMatrix: Record<MembershipRole, Array<{ resource: string; action: string }>> = {
  OWNER: [
    { resource: "*", action: "*" },
  ],
  ADMIN: [
    { resource: "delivery", action: "create" },
    { resource: "delivery", action: "read" },
    { resource: "delivery", action: "update" },
    { resource: "delivery", action: "delete" },
    { resource: "delivery", action: "assign" },
    { resource: "tracking", action: "read" },
    { resource: "tracking", action: "close" },
    { resource: "user", action: "read" },
    { resource: "user", action: "update" },
    { resource: "users", action: "read" },
    { resource: "users", action: "create" },
    { resource: "users", action: "update" },
  ],
  DISPATCHER: [
    { resource: "delivery", action: "read" },
    { resource: "delivery", action: "update" },
    { resource: "delivery", action: "assign" },
    { resource: "tracking", action: "read" },
    { resource: "tracking", action: "close" },
  ],
  DRIVER: [
    { resource: "delivery", action: "read" },
    { resource: "delivery", action: "update" },
    { resource: "tracking", action: "start" },
    { resource: "tracking", action: "write" },
    { resource: "tracking", action: "read" },
    { resource: "tracking", action: "close" },
  ],
  CUSTOMER: [
    { resource: "delivery", action: "read" },
    { resource: "tracking", action: "read" },
  ],
};

function isAllowed(
  role: MembershipRole,
  required: { resource: string; action: string },
): boolean {
  const perms = permissionMatrix[role] ?? [];
  return perms.some(
    (p) =>
      (p.resource === required.resource || p.resource === "*") &&
      (p.action === required.action || p.action === "*"),
  );
}

/** Type for route config access declaration. */
export interface AccessConfig {
  resource: string;
  action: string;
}

const aclPluginAsync: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", async (request: FastifyRequest, reply) => {
    // Read access requirement from route config
    const access = request.routeOptions?.config?.access;
    if (!access) return; // no access requirement declared on this route

    const org = request.org;
    if (!org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing org context" });
    }

    if (!isAllowed(org.role, access)) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Insufficient permissions" });
    }
  });
};

export const aclPlugin = fp(aclPluginAsync, {
  name: "acl",
  dependencies: ["auth", "org-context"],
});
