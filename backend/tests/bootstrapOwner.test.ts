import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../src/app.js'

describe('POST /onboarding/bootstrap-owner', () => {
    const originalSecret = process.env.BOOTSTRAP_OWNER_SECRET

    beforeEach(() => {
        process.env.BOOTSTRAP_OWNER_SECRET = 'test-bootstrap-secret-123'
    })

    afterEach(() => {
        if (originalSecret === undefined) delete process.env.BOOTSTRAP_OWNER_SECRET
        else process.env.BOOTSTRAP_OWNER_SECRET = originalSecret
    })

    it('rejeita quando BOOTSTRAP_OWNER_SECRET não está configurado (503)', async () => {
        delete process.env.BOOTSTRAP_OWNER_SECRET
        const app = await buildApp({
            enablePrisma: false,
            enableRedis: false,
            verifyIdToken: async () => ({ sub: 'kc-sub-1', email: 'owner@empresa.com' })
        })
        const res = await app.inject({
            method: 'POST',
            url: '/onboarding/bootstrap-owner',
            headers: { authorization: 'Bearer valid-jwt' },
            payload: { organizationName: 'Empresa', organizationSlug: 'empresa' }
        })
        assert.equal(res.statusCode, 503)
    })

    it('rejeita quando x-bootstrap-secret está ausente ou inválido (403)', async () => {
        const app = await buildApp({
            enablePrisma: false,
            enableRedis: false,
            verifyIdToken: async () => ({ sub: 'kc-sub-1', email: 'owner@empresa.com' })
        })
        const res = await app.inject({
            method: 'POST',
            url: '/onboarding/bootstrap-owner',
            headers: { authorization: 'Bearer valid-jwt', 'x-bootstrap-secret': 'wrong-secret' },
            payload: { organizationName: 'Empresa', organizationSlug: 'empresa' }
        })
        assert.equal(res.statusCode, 403)
    })

    it('rejeita requisição sem token JWT (401)', async () => {
        const app = await buildApp({
            enablePrisma: false,
            enableRedis: false,
            verifyIdToken: async () => {
                throw new Error('Unauthorized')
            }
        })

        const res = await app.inject({
            method: 'POST',
            url: '/onboarding/bootstrap-owner',
            headers: { 'x-bootstrap-secret': 'test-bootstrap-secret-123' },
            payload: { organizationName: 'Empresa Teste', organizationSlug: 'empresa-teste' }
        })

        assert.equal(res.statusCode, 401)
    })

    it('cria primeira organização, User.oidcSubject e Membership OWNER em transação Serializable (201)', async () => {
        const app = await buildApp({
            enablePrisma: false,
            enableRedis: false,
            verifyIdToken: async () => ({
                sub: 'kc-sub-owner-1',
                email: 'owner@empresa.com'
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
            headers: {
                authorization: 'Bearer valid-jwt',
                'x-bootstrap-secret': 'test-bootstrap-secret-123'
            },
            payload: { organizationName: 'Transportadora Real', organizationSlug: 'transportadora-real' }
        })

        assert.equal(res.statusCode, 201)
        const body = res.json()
        assert.equal(body.organization.slug, 'transportadora-real')
        assert.equal(body.membership.role, 'OWNER')
        assert.equal(body.membership.status, 'ACTIVE')
    })

    it('bloqueia execução repetida ou concorrência (409)', async () => {
        const app = await buildApp({
            enablePrisma: false,
            enableRedis: false,
            verifyIdToken: async () => ({
                sub: 'kc-sub-attacker',
                email: 'attacker@empresa.com'
            })
        })
        app.decorate('prisma', {
            $transaction: async () => {
                const err = new Error('Unique constraint failed') as Error & { code?: string }
                err.code = 'P2002'
                throw err
            }
        } as never)

        const res = await app.inject({
            method: 'POST',
            url: '/onboarding/bootstrap-owner',
            headers: {
                authorization: 'Bearer valid-jwt',
                'x-bootstrap-secret': 'test-bootstrap-secret-123'
            },
            payload: { organizationName: 'Outra Empresa', organizationSlug: 'outra-empresa' }
        })

        assert.equal(res.statusCode, 409)
    })
})
