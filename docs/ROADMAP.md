# Roadmap — Viagem Segura

## Concluído (DONE)

- **Fundação do Monorepo**: workspaces `packages/types`, `packages/validators`, `services/api`, `apps/*`, Docker Compose (PostGIS + Redis) e documentação base.
- **Schema Prisma Multi-tenant**: 14 modelos cobrindo organizações, usuários, memberships, clientes, entregadores, entregas, atribuições, eventos de entrega e amostras de localização.
- **Autenticação OIDC**: verificação de JWT com `jose` e injeção explícita de `verifyIdToken` no Fastify (sem estado global mutável).
- **Contexto de Organização e RBAC/ACL**: plugins `auth`, `org-context` e `acl` com `fastify-plugin` para aplicação global e leitura de `config.access` por rota.
- **CRUD de Entregas (`/delivery`)**: criação, leitura, atualização e remoção com escopo obrigatório por `organizationId`, geração server-side de `trackingCode` e `securityPin`, e omissão de `securityPin` nas respostas.
- **Suíte de Testes (Mocked DB + Socket.IO + API Client + DI)**: 47 testes passando + 1 suíte PostgreSQL preparada (`viagem-segura-api`: 40 passando + `postgres.integration.test.ts` condicional; `@viagem-segura/api-client`: 3; `@viagem-segura/validators`: 4).
- **Cliente API Tipado (`frontend/packages/api-client`)**: wrapper HTTP com base URL configurável, token em memória, tratamento de 401 (`onUnauthorized`) e respostas inválidas.
- **Painel Web (`frontend/apps/web`)**:
  - Layout com `Sidebar`, `Header`, proteção de rotas por role e Design System base (`Button`, `Input`, `Select`, `Modal`, `Table`, `Badge`, `Card`, `Loading`, `EmptyState`, `ErrorState`).
  - Telas integradas à API real: `Login` (`GET /me`), `Dashboard` (`GET /health` + `GET /delivery`), `Entregas` (`GET /delivery` + `POST /delivery`) e `Detalhes da Entrega` (`GET /delivery/:id`, eventos, atribuição, transições e rastreamento).
  - Módulos futuros (`Motoristas`, `Clientes`, `Relatórios`, `Configurações`, visão global de `Atribuições` e `Rastreamento`) com dependência de endpoint registrada explicitamente, sem dados fictícios.
- **Fundação de Rastreamento GPS e Tempo Real**:
  - Modelo `TrackingSession` + vínculo `LocationSample.sessionId` no Prisma.
  - Endpoints `/tracking` (`start`, `locations`, `GET /deliveries/:deliveryId`, `close`) com ACL, rate limit de amostras (2s), anti-duplicação, validação temporal e ocultação de coordenadas em sessões encerradas.
  - Encerramento automático transacional de sessões em `DELIVERED`, `CANCELLED`, `DELIVERY_FAILED` e troca/remoção de motorista.
  - Gateway Socket.IO autenticado com rooms server-side por organização/entrega e testes reais de cliente/servidor.
  - Infraestrutura isolada para PostgreSQL de testes (`infra/docker-compose.test.yml`, `.env.test.example`, `seed.test.ts`, `postgres.integration.test.ts`).

## Em Progresso / Próxima Etapa (IN PROGRESS / NEXT)

- **Execução de Testes com PostgreSQL Real e Redis Adapter**:
  - Subir `infra/docker-compose.test.yml` (bloqueado neste ambiente porque o daemon do Docker Desktop não estava iniciado) e executar `RUN_PG_INTEGRATION=true npm test`.
  - Conectar adapter Redis do Socket.IO (`@socket.io/redis-adapter`) para escala horizontal e ligar `attachTrackingSocket` ao `server.ts`.
  - Testes OIDC com chaves RSA reais geradas via `jose`.
- **Lint**: configurar ESLint no monorepo (atualmente não há script `lint` configurado).

## Planejado (TODO)

- **Aplicações Cliente, Entregador e Admin**: integração completa dos apps `apps/customer`, `apps/driver` e `apps/admin` com a API e Socket.IO, incluindo permissões de localização mobile e mapas.
- **Observabilidade, Retenção LGPD e Produção**: expurgo/anonimização agendada de `LocationSample`, métricas, CI/CD e hardening de deploy.
