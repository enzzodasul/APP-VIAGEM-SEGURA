# Roadmap — Viagem Segura

## Concluído (DONE)

- **Fundação do Monorepo**: workspaces `packages/types`, `packages/validators`, `services/api`, `apps/*`, Docker Compose (PostGIS + Redis) e documentação base.
- **Schema Prisma Multi-tenant**: 14 modelos cobrindo organizações, usuários, memberships, clientes, entregadores, entregas, atribuições, eventos de entrega e amostras de localização.
- **Autenticação OIDC**: verificação de JWT com `jose` e injeção explícita de `verifyIdToken` no Fastify (sem estado global mutável).
- **Contexto de Organização e RBAC/ACL**: plugins `auth`, `org-context` e `acl` com `fastify-plugin` para aplicação global e leitura de `config.access` por rota.
- **CRUD de Entregas (`/delivery`)**: criação, leitura, atualização e remoção com escopo obrigatório por `organizationId`, geração server-side de `trackingCode` e `securityPin`, e omissão de `securityPin` nas respostas.
- **Suíte de Testes (Mocked DB + DI)**: 36 testes passando (`@viagem-segura/validators`: 4, `viagem-segura-api`: 32 cobrindo health, OIDC, RBAC, ciclo de vida, atribuição de motorista, rollback transacional, concorrência e isolamento multiempresa).
- **Ciclo de Vida das Entregas (State Machine)**:
  - Transições válidas (`CREATED` → `READY` → `DISPATCHED` → `IN_TRANSIT` → `DELIVERED`, além de `CANCELLED` e `DELIVERY_FAILED`).
  - Registro atômico de `DeliveryEvent` em transação Prisma (`$transaction`) com guarda otimista de concorrência (`409 Conflict`).
  - Associação segura de motorista (`DeliveryAssignment`) validando `Membership` `ACTIVE` (`DRIVER`) e `DriverProfile` aprovado na mesma organização; restrição de `DRIVER` apenas a entregas atribuídas e bloqueio de `CUSTOMER`.

## Em Progresso / Próxima Etapa (IN PROGRESS / NEXT)

- **Testes com Infraestrutura Real**:
  - Testes de integração contra PostgreSQL/PostGIS real (Docker) e validação de migrations/concorrência real.
  - Testes OIDC com chaves RSA reais geradas via `jose`.
- **Lint**: configurar ESLint no monorepo (atualmente não há script `lint` configurado).

## Planejado (TODO)

- **Rastreamento GPS**: ingestão validada de `LocationSample` apenas para entregas atribuídas em estado ativo, com rate-limit e retenção definida.
- **Tempo Real**: distribuição de eventos autorizados via Socket.IO + Redis adapter.
- **Aplicações Cliente, Entregador e Admin**: integração completa dos apps `apps/customer`, `apps/driver` e `apps/admin` com a API.
- **Observabilidade e Produção**: métricas, logs estruturados com correlação, CI/CD e hardening de deploy.
