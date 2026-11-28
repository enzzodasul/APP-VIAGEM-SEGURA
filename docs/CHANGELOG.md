# Changelog — Viagem Segura

Todas as alterações relevantes do projeto serão registradas neste arquivo.

## [Unreleased]

### Added
- Endpoints `GET /delivery` (listagem paginada e filtrável por status com escopo por `organizationId` e `customerId` para `CUSTOMER`, sem `securityPin`) e `GET /me` (contexto autenticado do usuário e organização).
- Pacote `@viagem-segura/api-client` (`frontend/packages/api-client/`) com tipagem completa, callback de sessão expirada (401) e testes unitários.
- Painel Web (`frontend/apps/web/`): Design System base (`Button`, `Input`, `Select`, `Modal`, `Table`, `Badge`, `Card`, `Loading`, `EmptyState`, `ErrorState`), `AuthContext` com token em memória, layout (`Sidebar`, `Header`), `LoginPage`, `DashboardPage`, `DeliveriesPage` e `DeliveryDetailPage` integradas à API real.

### Changed
- Reorganização do monorepo para separação clara entre `backend/` (ex-`services/api`) e `frontend/` (`frontend/apps/web`, `frontend/apps/driver`, `frontend/apps/customer`, `frontend/packages/shared-types`, `frontend/packages/shared-validation`, `frontend/packages/api-client`, `frontend/packages/ui`).
- Estrutura base Vite + React + TypeScript criada em `frontend/apps/web/` com proxy para API (`4000`), tokens iniciais de Design System para Figma e mapa de rotas.
- Atualizados `package.json` raiz, `tsconfig`s, `README.md`, `docs/GUIA_DO_DESENVOLVEDOR.md` e `ADR-008`.

### Added
- Modelo `TrackingSession`, enum `TrackingSessionStatus` e relacionamento `LocationSample.sessionId` no schema Prisma (`services/api/prisma/schema.prisma`).
- Serviço e rotas de rastreamento GPS (`services/api/src/modules/tracking/tracking.service.ts` e `tracking.routes.ts`): início de sessão apenas para `DRIVER` atribuído em `IN_TRANSIT`, envio validado de amostras (limites geográficos, drift temporal, anti-duplicidade, frequência mínima de 2s), consulta segura pelo cliente (`isStale` e ocultação após encerramento) e fechamento administrativo.
- Encerramento automático de `TrackingSession` integrado às transações de transição terminal e alteração/remoção de motorista em `delivery.lifecycle.ts`.
- Gateway em tempo real Socket.IO (`services/api/src/realtime/tracking.socket.ts`) com autenticação OIDC, verificação de `Membership` `ACTIVE` e rooms controladas pelo servidor (`org:{orgId}:delivery:{deliveryId}`).
- Infraestrutura isolada de testes PostgreSQL (`infra/docker-compose.test.yml`, `services/api/.env.test.example`, `services/api/prisma/seed.test.ts`, `services/api/tests/postgres.integration.test.ts`).
- Suítes `tracking.gps.test.ts` e `tracking.socket.test.ts` (42 testes passando + 1 suíte PostgreSQL condicional).
- ADR-007 em `docs/DECISIONS.md` e documentação de rastreamento/LGPD/tempo real.
- Serviço de ciclo de vida e atribuição segura de motoristas (`services/api/src/modules/delivery/delivery.lifecycle.ts`) com máquina de estados, guarda otimista de concorrência (`409 Conflict`), transações atômicas (`Delivery` + `DeliveryEvent`) e isolamento `Serializable` na atribuição (`DeliveryAssignment`).
- Endpoints de ciclo de vida e atribuição em `delivery.routes.ts`: `POST /delivery/:id/transition`, `GET /delivery/:id/events`, `POST /delivery/:id/assign`, `GET /delivery/:id/assignment`, `DELETE /delivery/:id/assignment`.
- Permissão `delivery:assign` na matriz ACL (`ADMIN` e `DISPATCHER`, além de `OWNER`) e verificação de `MembershipStatus.ACTIVE` no `orgContextPlugin`.
- Suíte de testes `services/api/tests/delivery.lifecycle.test.ts` (12 novos testes, totalizando 36 testes passando no monorepo).
- ADR-006 em `docs/DECISIONS.md` e documentação de ciclo de vida/endpoints em `docs/ARCHITECTURE.md` e `docs/GUIA_DO_DESENVOLVEDOR.md`.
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
