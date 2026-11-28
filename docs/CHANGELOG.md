# Changelog — Viagem Segura

Todas as alterações relevantes do projeto serão registradas neste arquivo.

## [Unreleased]

### Added
- Plugin de autenticação OIDC (`services/api/src/plugins/oidc.ts` e `auth.ts`) usando `jose` e decorator `fastify.verifyIdToken` com injeção de dependência por instância.
- Variável de ambiente opcional `OIDC_AUDIENCE` em `services/api/src/config/env.ts`.
- Plugin de contexto organizacional (`services/api/src/plugins/orgContext.ts`) resolvendo `Membership` e `role` por organização.
- Plugin de controle de acesso (`services/api/src/plugins/acl.ts`) com matriz de permissões RBAC (`OWNER`, `ADMIN`, `DISPATCHER`, `DRIVER`, `CUSTOMER`) baseada em `config.access`.
- Declarações de tipo Fastify (`services/api/src/types/auth.d.ts` e `fastify.d.ts`) para `request.user`, `request.org`, `fastify.verifyIdToken` e `FastifyContextConfig.access`.
- Rotas protegidas de entrega (`services/api/src/modules/delivery/delivery.routes.ts`) alinhadas ao schema Prisma, com geração server-side de `trackingCode` e `securityPin` e isolamento por `organizationId`.
- Testes automatizados de autenticação e ACL/multi-tenancy (`services/api/tests/auth.test.ts` e `services/api/tests/delivery.auth.acl.test.ts`).
- Documentação atualizada (`README.md`, `docs/ROADMAP.md`, `docs/CHANGELOG.md`, `docs/GUIA_DO_DESENVOLVEDOR.md`).

### Fixed
- Encapsulamento dos plugins `auth`, `org-context` e `acl` com `fastify-plugin` para aplicação global dos hooks em rotas filhas (`/delivery`).
- Ordenação de hooks ACL usando `request.routeOptions.config.access` em vez de mutação de request no handler.
- Remoção de estado global mutável nos testes de OIDC e alinhamento dos campos do CRUD de entregas com o schema Prisma.
- Exclusão explícita de `securityPin` nas consultas `GET` e `PATCH` de entregas.

## [0.1.0] - Foundation
- Estrutura inicial do monorepo, API Fastify com health checks, schema Prisma expandido, Docker Compose (PostGIS + Redis) e documentação arquitetural inicial.
