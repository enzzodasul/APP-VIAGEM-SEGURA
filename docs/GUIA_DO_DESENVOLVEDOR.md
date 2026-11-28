# Guia do Desenvolvedor — Viagem Segura

## 1. Estrutura e Workspaces

O repositório utiliza npm workspaces:
- `packages/types`: interfaces e enums compartilhados.
- `packages/validators`: schemas Zod e testes unitários.
- `services/api`: API Fastify + Prisma + Redis.
- `apps/customer`, `apps/driver`, `apps/admin`: aplicações front-end/mobile.

## 2. Variáveis de Ambiente

Copie os exemplos de `.env.example` quando for rodar com serviços externos. Em ambiente de testes unitários/HTTP com mocks (`enablePrisma: false`, `enableRedis: false`), não é necessário banco ou Redis ativos.

Principais variáveis da API (`services/api/src/config/env.ts`):
- `DATABASE_URL`: string de conexão PostgreSQL.
- `REDIS_URL`: string de conexão Redis.
- `OIDC_ISSUER`, `OIDC_JWKS_URI`, `OIDC_AUDIENCE`: configuração do provedor OIDC.

## 3. Pipeline de Segurança da API

A ordem dos plugins globais em `services/api/src/app.ts` é:
1. `helmet`, `cors`, `rateLimit`
2. `prisma` e `redis` (quando habilitados)
3. `authPlugin` (`fastify-plugin`): valida o token `Authorization: Bearer <token>` via `fastify.verifyIdToken(token)` e popula `request.user`.
4. `orgContextPlugin` (`fastify-plugin`, depende de `auth`): consulta `Membership` do usuário (respeitando `x-organization-id` quando informado) e popula `request.org = { id, role }`.
5. `aclPlugin` (`fastify-plugin`, depende de `auth` e `org-context`): lê `request.routeOptions.config.access` e valida `request.org.role` contra a matriz de permissões.

## 4. Como escrever testes de rotas protegidas

- Utilize `buildApp({ enablePrisma: false, enableRedis: false, verifyIdToken })` injetando um verificador por instância de teste — nunca utilize estado global compartilhado.
- Forneça um mock de `prisma` compatível com o schema real (respeitando `where`, `select`, `updateMany` e `deleteMany` com `organizationId`).
- Sempre teste os cenários: sem token (`401`), token inválido (`401`), sem membership (`403`), papel sem permissão (`403`), mesma organização (`200`/`201`/`204`) e outra organização (`404`).

## 5. Endpoints de Entrega (`/delivery`)

- `GET /delivery/:id`, `POST /delivery`, `PATCH /delivery/:id`, `DELETE /delivery/:id`: CRUD com escopo por `organizationId` e omissão de `securityPin`.
- `POST /delivery/:id/transition`: transição atômica de status (`DeliveryStatus`) + criação de `DeliveryEvent` com guarda otimista (`409 Conflict`).
- `GET /delivery/:id/events`: histórico cronológico de eventos da entrega.
- `POST /delivery/:id/assign`, `GET /delivery/:id/assignment`, `DELETE /delivery/:id/assignment`: atribuição/consulta/remoção de motorista (`DRIVER` ativo e aprovado na mesma organização).

## 6. Comandos úteis

```bash
# Validar schema Prisma (requer DATABASE_URL definida no ambiente)
npx prisma validate --schema=services/api/prisma/schema.prisma

# Gerar Prisma Client
npm run prisma:generate --workspace=services/api

# Typecheck, build e testes
npm run typecheck
npm run build
npm test
```
