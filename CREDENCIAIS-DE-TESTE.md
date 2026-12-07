# Credenciais de Teste — Ambiente de Desenvolvimento Local

> **AVISO DE SEGURANÇA**: Estas credenciais são **exclusivas para desenvolvimento local** (`infra/keycloak/realm-dev.json` + `backend/prisma/seed.dev.ts`). Nunca utilize estas contas ou senhas em ambientes de homologação ou produção.

## 1. Contas de Desenvolvimento (Keycloak Realm `viagem-rastreada-dev`)

| Perfil (`MembershipRole`) | E-mail / Usuário | Senha | Detalhes Adicionais | Finalidade |
| :--- | :--- | :--- | :--- | :--- |
| **ADMIN** | `dev.admin@viagemrastreada.local` | `DevPassword123!` | Org: `00000000-0000-4000-8000-000000000001` | Gestão do Painel Web, convites comerciais e solicitações `COMMERCIAL_NETWORK`. |
| **DRIVER** | `dev.driver@viagemrastreada.local` | `DevPassword123!` | Username: `dev-driver` · Código: `DEV-DRV-001` | App Entregador: disponibilidade online/offline, convites, aceite de entregas, GPS e chat. |
| **CUSTOMER** | `dev.customer@viagemrastreada.local` | `DevPassword123!` | — | App Cliente: conexão com motorista, solicitações `PERSONAL_NETWORK`, rastreamento e chat. |

## 2. Endereços de Acesso Local

- **Keycloak (OIDC)**: `http://localhost:8080` (realm `viagem-rastreada-dev`)
- **Backend Fastify + Socket.IO**: `http://localhost:4000`
- **Painel Web (Admin/Loja)**: `http://localhost:5173` (ou próxima porta livre, ex.: `5176`)
- **Aplicativo Driver (Entregador)**: `http://localhost:5174` (ou próxima porta livre, ex.: `5177`)
- **Aplicativo Customer (Cliente)**: `http://localhost:5175` (ou próxima porta livre, ex.: `5178`)

## 3. Como Entrar em Cada Aplicação

1. Suba a infraestrutura e aplique o seed:
   ```bash
   docker compose -f infra/docker-compose.yml up -d
   npm run seed:dev --workspace=backend
   ```
2. Inicie o backend e os frontends desejados:
   ```bash
   npm run dev:backend
   npm run dev:web
   npm run dev --workspace=frontend/apps/driver
   npm run dev --workspace=frontend/apps/customer
   ```
3. Em cada tela de login, mantenha a aba **E-mail e Senha** selecionada e informe o e-mail e a senha correspondentes ao perfil. A renovação de token (`refresh_token`) ocorre automaticamente antes do vencimento.

## 4. O que Testar

- **Painel Web (`ADMIN`)**: Dashboard, **Entregadores** (Rede de Motoristas, convites comerciais e envio de `ServiceRequest` `COMMERCIAL_NETWORK`).
- **App Cliente (`CUSTOMER`)**: Conexão com `dev-driver` / `DEV-DRV-001`, criação de `ServiceRequest` `PERSONAL_NETWORK`, acompanhamento em tempo real (`tracking:update` / `tracking:closed`) e **Chat da Entrega**.
- **App Entregador (`DRIVER`)**: Alternância Online/Offline, geração de convites & QR Code, aceite/recusa de solicitações (`409 DRIVER_BUSY` quando já há entrega ativa), envio contínuo de GPS (`watchPosition`) na aba **Mapa**, transições de entrega e **Chat Operacional**.
- **Bloqueio após conclusão**: Ao concluir uma entrega (`DELIVERED`), o backend encerra a `TrackingSession` e bloqueia novas mensagens no chat (`409 DELIVERY_TERMINAL`), mantendo o histórico consultável.
