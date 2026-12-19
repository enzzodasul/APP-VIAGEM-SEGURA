import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

const bootstrapBodySchema = z.object({
    organizationName: z.string().trim().min(2).max(120),
    organizationSlug: z
        .string()
        .trim()
        .min(2)
        .max(80)
        .regex(/^[a-z0-9-]+$/, 'Slug deve conter apenas letras minúsculas, números e hífen.')
})

export async function bootstrapOwnerRoutes(fastify: FastifyInstance): Promise<void> {
    fastify.post(
        '/onboarding/bootstrap-owner',
        async (request, reply) => {
            const authUser = request.user
            if (!authUser?.sub) {
                return reply.status(401).send({ error: 'UNAUTHORIZED', message: 'Identidade OIDC ausente.' })
            }

            const parsed = bootstrapBodySchema.safeParse(request.body)
            if (!parsed.success) {
                return reply.status(400).send({
                    error: 'VALIDATION_ERROR',
                    message: 'Dados inválidos para criação da organização.',
                    issues: parsed.error.issues
                })
            }

            const { organizationName, organizationSlug } = parsed.data

            const result = await fastify.prisma.$transaction(async (tx) => {
                const existingOwner = await tx.membership.findFirst({
                    where: { role: 'OWNER', status: 'ACTIVE' },
                    select: { id: true }
                })
                if (existingOwner) {
                    return { conflict: true as const }
                }

                const existingOrg = await tx.organization.findFirst({
                    select: { id: true }
                })
                if (existingOrg) {
                    return { conflict: true as const }
                }

                const org = await tx.organization.create({
                    data: {
                        name: organizationName,
                        slug: organizationSlug
                    }
                })

                const user = await tx.user.upsert({
                    where: { oidcSubject: authUser.sub },
                    update: {
                        email: authUser.email ?? `${authUser.sub}@oidc.local`,
                        fullName: authUser.email ?? 'Proprietário'
                    },
                    create: {
                        oidcSubject: authUser.sub,
                        email: authUser.email ?? `${authUser.sub}@oidc.local`,
                        fullName: authUser.email ?? 'Proprietário'
                    }
                })

                const membership = await tx.membership.create({
                    data: {
                        userId: user.id,
                        organizationId: org.id,
                        role: 'OWNER',
                        status: 'ACTIVE'
                    }
                })

                return { conflict: false as const, org, user, membership }
            })

            if (result.conflict) {
                return reply.status(409).send({
                    error: 'BOOTSTRAP_ALREADY_COMPLETED',
                    message: 'Bootstrap já concluído: já existe uma organização e um OWNER ativo.'
                })
            }

            return reply.status(201).send({
                organization: {
                    id: result.org.id,
                    name: result.org.name,
                    slug: result.org.slug
                },
                membership: {
                    id: result.membership.id,
                    role: result.membership.role,
                    status: result.membership.status
                }
            })
        }
    )
}
