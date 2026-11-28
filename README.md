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

- **Back-end (`backend/`)**: autenticação OIDC (`jose`), contexto organizacional (`Membership`), RBAC/ACL, CRUD de entregas, máquina de estados com eventos atômicos (`DeliveryEvent`), atribuição segura (`DeliveryAssignment`), rastreamento GPS (`TrackingSession` + `LocationSample`) e gateway Socket.IO.
- **Front-end Web (`frontend/apps/web/`)**: estrutura base Vite + React + TypeScript configurada com proxy para a API (`4000`), tokens CSS preparados para Figma e mapa de rotas planejadas.
- **Testes**: 43 testes no monorepo (`@viagem-segura/validators`: 4, `viagem-segura-api`: 38 passando com mocks em memória + 1 suíte PostgreSQL real condicional em `backend/tests/postgres.integration.test.ts`).

## Comandos da Raiz

```bash
npm install              # Instala dependências de todos os workspaces
npm run prisma:generate  # Gera o Prisma Client
npm run typecheck        # Verifica tipos em todos os workspaces
npm run build            # Compila backend e frontend web
npm test                 # Executa todos os testes
```
