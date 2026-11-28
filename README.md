# Viagem Segura

Plataforma SaaS multiempresa para gestão e rastreamento de entregas em tempo real.

## Estado atual

A API (`services/api`) conta com a fundação de segurança, isolamento multiempresa e CRUD de entregas implementados e validados com testes automatizados (com mocks de Prisma e OIDC):

- **Autenticação OIDC (`services/api/src/plugins/oidc.ts`, `auth.ts`)**: validação de Bearer JWT via `jose` (JWKS remoto em produção, injeção de dependência via decorator `fastify.verifyIdToken` para testes isolados).
- **Contexto Organizacional (`services/api/src/plugins/orgContext.ts`)**: resolução do `organizationId` e `role` do usuário autenticado via `Membership` (suportando header `x-organization-id` quando aplicável).
- **Autorização RBAC / ACL (`services/api/src/plugins/acl.ts`)**: matriz de permissões por papel (`OWNER`, `ADMIN`, `DISPATCHER`, `DRIVER`, `CUSTOMER`) lida a partir de `config.access` na definição de cada rota.
- **CRUD e Ciclo de Vida de Entregas (`services/api/src/modules/delivery/`)**: endpoints `/delivery` (`GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id`, `POST /:id/transition`, `GET /:id/events`, `POST /:id/assign`, `GET /:id/assignment`, `DELETE /:id/assignment`), máquina de estados (`CREATED → READY → DISPATCHED → IN_TRANSIT → DELIVERED`, além de `CANCELLED` e `DELIVERY_FAILED`), atribuição segura via `DeliveryAssignment`, geração server-side de `trackingCode` e `securityPin` (PIN omitido das respostas), transações atômicas com `DeliveryEvent`, controle de concorrência otimista (`409 Conflict`) e isolamento obrigatório por `organizationId`.
- **Observabilidade e Segurança base**: Helmet, CORS, Rate Limit, endpoints `/health`, `/health/live` e `/health/ready`, além de `Prisma` e `Redis` opcionais por configuração.

> **Nota:** Os testes automatizados atuais executam contra Fastify real (`fastify.inject`) utilizando mocks em memória para Prisma e verificador OIDC injetado por instância. Testes contra PostgreSQL/PostGIS real e provedor OIDC externo dependem de infraestrutura ativa.

## Arquitetura do Monorepo

- `apps/customer`: aplicativo do cliente (React Native / Expo).
- `apps/driver`: aplicativo do entregador (React Native / Expo).
- `apps/admin`: painel administrativo web.
- `packages/types`: tipos compartilhados.
- `packages/validators`: schemas Zod compartilhados e testes unitários.
- `services/api`: API Fastify + TypeScript + Prisma + Redis.
- `infra`: serviços locais (`docker-compose.yml` com PostgreSQL/PostGIS e Redis) e diretrizes operacionais.
- `docs`: arquitetura, decisões (ADRs), modelo de dados, segurança, roadmap e guia do desenvolvedor.

## Pré-requisitos

- Node.js LTS (v20+ / v22+)
- npm
- Docker Desktop (para PostgreSQL/PostGIS e Redis locais)
- Git

## Comandos principais

```bash
# Instalar dependências
npm install

# Gerar Prisma Client
npm run prisma:generate --workspace=services/api

# Verificar tipos em todos os workspaces
npm run typecheck

# Compilar API
npm run build

# Executar testes (validators + api)
npm test
```

Consulte [docs/GUIA_DO_DESENVOLVEDOR.md](docs/GUIA_DO_DESENVOLVEDOR.md) e [docs/ROADMAP.md](docs/ROADMAP.md) para detalhes de configuração e próximos passos.

## Princípios

- O servidor é a fonte de verdade.
- Isolamento de dados por organização (`organizationId`).
- Menor privilégio por padrão (RBAC + ACL declarativo por rota).
- Nenhum segredo no Git e `securityPin` nunca exposto em listagens/consultas.
- Rastreamento apenas durante uma entrega autorizada e atribuída.
- Toda funcionalidade sensível precisa de testes de autorização e isolamento multiempresa.
