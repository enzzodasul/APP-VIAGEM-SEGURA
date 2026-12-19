import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../src/app.js'

describe('POST /onboarding/bootstrap-owner', () => {
    it('rejeita requisição sem token JWT (401)', async () => {
        const app = await buildApp({
            enablePrisma: false,
            enableRedis: false,
            enableRedis: false,
            prismaOverride: {} as never,
            verifyIdToken: async () => {
                throw new Error('Unauthorized')
            }
        })

        const res = await app.inject({
            method: 'POST',
            url: '/onboarding/bootstrap-owner',
            payload: { organizationName: 'Empresa Teste', organizationSlug: 'empresa-teste' }
        })

        assert.equal(res.statusCode, 401)
    })

    it('cria primeira organização, User.oidcSubject e Membership OWNER em transação (201)', async () => {
        const app = await buildApp({
            enablePrisma: false,
            enableRedis: false,
            verifyIdToken: async () => ({
                sub: 'kc-sub-owner-1',
                email: 'owner@empresa.com',
                name: 'Proprietário Real'
            })
        })
        app.decorate('prisma', {
            $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
                fn({
                    membership: {
                        findFirst: async () => null,
                        create: async (args: { data: Record<string, unknown> }) => ({
                            id: 'mem-1',
                            ...args.data
                        })
                    },
                    organization: {
                        findFirst: async () => null,
                        create: async (args: { data: Record<string, unknown> }) => ({
                            id: 'org-1',
                            ...args.data
                        })
                    },
                    user: {
                        upsert: async (args: { create: Record<string, unknown> }) => ({
                            id: 'usr-1',
                            ...args.create
                        })
                    }
                })
        } as never)

        const res = await app.inject({
            method: 'POST',
            url: '/onboarding/bootstrap-owner',
            headers: { authorization: 'Bearer valid-jwt' },
            payload: { organizationName: 'Transportadora Real', organizationSlug: 'transportadora-real' }
        })

        assert.equal(res.statusCode, 201)
        const body = res.json()
        assert.equal(body.organization.slug, 'transportadora-real')
        assert.equal(body.membership.role, 'OWNER')
        assert.equal(body.membership.status, 'ACTIVE')
    })

    it('bloqueia execução repetida quando já existe OWNER/organização (409)', async () => {
        const app = await buildApp({
            enablePrisma: false,
            enableRedis: false,
            verifyIdToken: async () => ({
                sub: 'kc-sub-attacker',
                email: 'attacker@empresa.com'
            })
        })
        app.decorate('prisma', {
            $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
                fn({
                    membership: {
                        findFirst: async () => ({ id: 'existing-owner' })
                    }
                })
        } as never)

        const res = await app.inject({
            method: 'POST',
            url: '/onboarding/bootstrap-owner',
            headers: { authorization: 'Bearer valid-jwt' },
            payload: { organizationName: 'Outra Empresa', organizationSlug: 'outra-empresa' }
        })

        assert.equal(res.statusCode, 409)
    })
})
