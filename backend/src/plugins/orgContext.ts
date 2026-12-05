// Organization context plugin
// ---------------------------------------------------------------
// After authentication, resolves the user's organization via the
// Membership table and attaches it to the request as `request.org`.
//
// Wrapped with fastify-plugin so the preHandler hook is visible
// to all child contexts.
// ---------------------------------------------------------------

import type { FastifyPluginAsync } from "fastify";
import fp from "fastify-plugin";

const orgContextPluginAsync: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", async (request, reply) => {
    // auth plugin should have populated request.user
    const user = (request as any).user;
    if (!user || !user.sub) {
      // No authenticated user – let downstream handlers deal with it
      return;
    }

    // Resolve membership (organization + role) from the database
    const membership = user.orgClaim
      ? await fastify.prisma.membership.findUnique({
          where: {
            userId_organizationId: {
              userId: user.sub,
              organizationId: user.orgClaim,
            },
          },
          select: { organizationId: true, role: true, status: true },
        })
      : await fastify.prisma.membership.findFirst({
          where: {
            userId: user.sub,
            status: "ACTIVE",
          },
          select: { organizationId: true, role: true, status: true },
        });

    if (!membership || (membership.status && membership.status !== "ACTIVE")) {
      return reply
        .code(403)
        .send({ error: "FORBIDDEN", message: "User has no active organization membership" });
    }

    (request as any).org = {
      id: membership.organizationId,
      role: membership.role,
    };
  });
};

export const orgContextPlugin = fp(orgContextPluginAsync, {
  name: "org-context",
  dependencies: ["auth"],
});
