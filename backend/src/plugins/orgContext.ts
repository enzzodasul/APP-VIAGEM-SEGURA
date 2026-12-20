// Organization context plugin
// Resolves the authenticated Keycloak subject to the internal User.id,
// then resolves the user's active organization membership.

import type { FastifyPluginAsync } from 'fastify'
import fp from 'fastify-plugin'

const orgContextPluginAsync: FastifyPluginAsync = async (fastify) => {
    fastify.addHook('preHandler', async (request, reply) => {
        const authUser = (request as any).user

        if (!authUser?.sub || request.url === '/onboarding/bootstrap-owner') {
            return
        }

        // Keycloak sub is stored in User.oidcSubject, not User.id.
        const dbUser = await fastify.prisma.user.findUnique({
            where: { oidcSubject: authUser.sub },
            select: { id: true, isActive: true }
        })

        if (!dbUser || !dbUser.isActive) {
            return reply.code(403).send({
                error: 'FORBIDDEN',
                message: 'User not found or inactive'
            })
        }

        // Membership.userId references the internal User.id.
        const membership = authUser.orgClaim
            ? await fastify.prisma.membership.findUnique({
                  where: {
                      userId_organizationId: {
                          userId: dbUser.id,
                          organizationId: authUser.orgClaim
                      }
                  },
                  select: {
                      organizationId: true,
                      role: true,
                      status: true
                  }
              })
            : await fastify.prisma.membership.findFirst({
                  where: {
                      userId: dbUser.id,
                      status: 'ACTIVE'
                  },
                  select: {
                      organizationId: true,
                      role: true,
                      status: true
                  }
              })

        if (!membership || membership.status !== 'ACTIVE') {
            return reply.code(403).send({
                error: 'FORBIDDEN',
                message: 'User has no active organization membership'
            })
        }

        ;(request as any).org = {
            id: membership.organizationId,
            role: membership.role,
            userId: dbUser.id
        }
    })
}

export const orgContextPlugin = fp(orgContextPluginAsync, {
    name: 'org-context',
    dependencies: ['auth']
})
