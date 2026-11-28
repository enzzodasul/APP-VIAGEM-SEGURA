# Viagem Segura

Plataforma SaaS multiempresa para gestão e rastreamento de entregas em tempo real, organizada em monorepo com separação clara entre **Back-end** e **Front-end**.

## Estrutura do Projeto

```text
App-ViagemSegura/
├── backend/                     # API Fastify + TypeScript + Prisma + Socket.IO (porta 4000)
│   ├── src/
│   ├── prisma/
│   └── tests/
├── frontend/
│   ├── apps/
│   │   ├── web/                 # Painel Web React + Vite + TypeScript (porta 5173)
│   │   ├── driver/              # Aplicativo do entregador (Expo / React Native planejado)
│   │   └── customer/            # Aplicativo do cliente (Expo / React Native planejado)
│   └── packages/
│       ├── api-client/          # Cliente HTTP/Socket compartilhado (reservado)
│       ├── shared-types/        # @viagem-segura/types
│       ├── shared-validation/   # @viagem-segura/validators (Zod)
│       └── ui/                  # Design System / Figma tokens (reservado)
├── infra/                       # Docker Compose (PostgreSQL/PostGIS + Redis)
├── docs/                        # Arquitetura, ADRs, Roadmap, Changelog e Guia
└── package.json                 # Workspaces npm na raiz
```

## Execução Rápida (Terminais Separados)

- **Terminal 1 — Back-end (porta `4000`)**:
  ```bash
  cd backend
  npm run dev
  ```
- **Terminal 2 — Front-end Web (porta `5173`)**:
  ```bash
  cd frontend/apps/web
  npm run dev
  ```

> **Guia completo para iniciantes:** consulte [docs/GUIA_DO_DESENVOLVEDOR.md](docs/GUIA_DO_DESENVOLVEDOR.md) com o passo a passo de VS Code, Docker (PostgreSQL + Redis), variáveis de ambiente, testes e execução simultânea.

## Estado Atual

- **Back-end (`backend/`)**: autenticação OIDC (`jose`), endpoint `GET /me`, contexto organizacional (`Membership`), RBAC/ACL, listagem e CRUD de entregas (`GET /delivery`, `GET /:id`, `POST`, `PATCH`, `DELETE`), máquina de estados com eventos atômicos (`DeliveryEvent`), atribuição segura (`DeliveryAssignment`), rastreamento GPS (`TrackingSession` + `LocationSample`) e gateway Socket.IO.
- **Front-end Web (`frontend/apps/web/`)**: painel operacional React + Vite + TypeScript integrado à API via `@viagem-segura/api-client` (`Login`, `Dashboard`, `Entregas`, `Detalhes da Entrega` com transição de status, atribuição e rastreamento), componentes base de Design System e tokens CSS para Figma.
- **Testes**: 48 testes no monorepo (`viagem-segura-api`: 40 passando + 1 suíte PostgreSQL condicional; `@viagem-segura/api-client`: 3 passando; `@viagem-segura/validators`: 4 passando).

## Comandos da Raiz

```bash
npm install              # Instala dependências de todos os workspaces
npm run prisma:generate  # Gera o Prisma Client
npm run typecheck        # Verifica tipos em todos os workspaces
npm run build            # Compila backend e frontend web
npm test                 # Executa todos os testes
```
