# Próximos Passos Operacionais — Viagem Rastreada

## 1. Versão Atual
`1.5.0` (Fases 5.0–6.0.1 concluídas: ServiceRequest, Rede Comercial, Rastreamento GPS/Socket.IO e Chat Persistido)

## 2. Estado Real do Projeto
- **Backend (`backend/`)**: Funcional com Fastify, Prisma, PostgreSQL, Socket.IO e Redis opcional (`REDIS_ENABLED`). 43 testes automatizados aprovados.
- **Painel Web (`frontend/apps/web`)**: Funcional com React + Vite, Login OIDC, Dashboard, Gestão de Entregas, Detalhes e `TrackingPage` com Leaflet + Socket.IO.
- **Apps Mobile (`frontend/apps/driver` e `frontend/apps/customer`)**: Aplicações web/PWA executáveis em React + Vite (não são apps React Native nativos).
- **Licença**: O repositório não possui arquivo `LICENSE` definido.

## 3. Última Etapa Concluída
- **Fase 2 Local (Autenticação Própria, Socket.IO, GPS e Entrega Completa)**:
  - Autenticação própria (`/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email`) validada contra PostgreSQL local (`localhost:5435`) e Redis local.
  - Fluxo completo validado: `POST /delivery` (201), isolamento multiempresa (404), `POST /delivery/:id/assign` (200), transições `CREATED -> READY -> DISPATCHED -> IN_TRANSIT -> DELIVERED` (200), `POST /tracking/deliveries/:id/start` (201), envio de GPS simulado `POST /tracking/sessions/:id/locations` (201), broadcast Socket.IO `tracking:update` recebido por WEB e CUSTOMER (e isolado de outra organização), e `npm test` (112/112 backend, 3/3 api-client, 4/4 validators, 24/24 DOM jsdom, 11/11 PKCE) + `npm run typecheck` (8 workspaces).
  - Validação interativa em navegador (Google Chrome headless via `playwright-core`):
    - Conexão pessoal `DriverConnection` (`0dd2d5b2-efe9-4954-94a8-5e8d076c565d`) criada pela UI do `CUSTOMER` e aceita pela UI do `DRIVER` (`ACCEPTED`), sincronizada no `CUSTOMER`.
    - Criação de solicitação de entrega pela UI do `CUSTOMER` (`POST /service-requests` → HTTP `201`, ID `b50cd81c-dc6f-497c-9d1d-fef94950a4ca`, `routeProvider: VALHALLA`).
  - Pendência para Fase 3/4: aceitação da `ServiceRequest` pelo `DRIVER`, acompanhamento em tempo real no `CUSTOMER`/`WEB` e execução da migration `20261220000000_add_own_auth_tables` + bootstrap do primeiro OWNER em produção.

## 4. Próxima Tarefa Exata
- **Fase 1 — Base do Perfil Profissional**: Revisar o modelo `DriverProfile` no `backend/prisma/schema.prisma` para suportar nome profissional, nome de usuário exclusivo (`username`), identificador de conexão e controles de privacidade, acompanhado de testes unitários e de validação.

## 5. Arquivos Envolvidos
- `package.json`
- `README.md`
- `proximos-passos.md`
- `docs/CHANGELOG.md`
- `docs/ROADMAP.md`

## 6. Funcionalidades Implementadas
- Autenticação OIDC Bearer, RBAC, ACL e isolamento multiempresa (`organizationId`).
- CRUD e máquina de estados de entregas (`Delivery`, `DeliveryAssignment`, `DeliveryEvent`).
- Rastreamento GPS (`TrackingSession`, `LocationSample`) e Socket.IO (`tracking:subscribe`, `tracking:update`, `tracking:closed`).
- Redis opcional controlado por `REDIS_ENABLED`.
- Painel Web completo para gestão e mapa em tempo real.

## 7. Funcionalidades Pendentes (Escopo 1.5.0)
- Módulo `driver-network` (redes pessoais e comerciais).
- Perfil profissional independente do motorista com `username` exclusivo e QR Code/convites.
- Aceite/recusa de solicitações de serviço desacopladas de conexão.
- Chat persistido entre entregador e cliente/estabelecimento.

## 8. Bugs Conhecidos / Limitações
- `frontend/apps/driver` e `frontend/apps/customer` são aplicações React + Vite (web/PWA), sem rastreamento GPS em segundo plano nativo (Android/iOS).
- O painel `CHAT` no app do entregador está preparado estruturalmente, aguardando endpoint de chat no backend.
- **Autenticação Local**: O backend exige um JWT válido assinado por um provedor OIDC externo (`OIDC_JWKS_URI`, `OIDC_ISSUER_URL`, `OIDC_AUDIENCE`) e uma `Membership` ativa no PostgreSQL (`userId` + `organizationId`). Não há endpoint local de login por email/senha nem emissor OIDC embutido no repositório.

## 9. Testes Executados e Resultados
- `npm run typecheck`: aprovado em todos os 7 workspaces.
- `npm run test --workspace=backend`: 43 testes aprovados, 0 falhas.

## 10. Comandos Necessários para Continuar
```bash
npm run typecheck
npm run test --workspace=backend
npm run build --workspaces --if-present
```

## 11. Decisões Arquiteturais
- Manter monólito modular (Fastify + Prisma + PostgreSQL + Socket.IO).
- Não introduzir microsserviços, Kafka ou RabbitMQ.
- Foco exclusivo em entregas; transporte de passageiros não habilitado sem avaliação legal/regulatória.

## 12. Último Commit Realizado
- `2376ba2` (`feat(mobile): implementa apps executaveis do entregador e cliente`) — anterior ao commit inicial da 1.5.0.

## 13. Próximo Commit Planejado
- `docs: adiciona CREDENCIAIS-DE-TESTE.md e atualiza documentacao ate Fase 6.0.1`


---

## Viagem Rastreada 1.6.0.1 — Integração dos Mapas Ativos (07/12/2026)

### O que foi implementado e validado
- **Driver (`http://localhost:5177`):** `LiveDeliveryMap.tsx` integrado na aba `MAPA` (`App.tsx`), exibindo posição GPS real via `navigator.geolocation.watchPosition`, destino, status do GPS, status da conexão e botão "Centralizar em mim".
- **Customer (`http://localhost:5174`):** `CustomerLiveMap` (`LiveDeliveryMap.tsx`) integrado na aba `track` para a entrega ativa, recebendo atualizações via Socket.IO (`tracking:update`) e `GET /tracking/deliveries/:deliveryId`, com indicador de posição desatualizada (`> 30s`).
- **Central Web (`http://localhost:5173`):** `TrackingPage.tsx` utiliza `tracking:subscribe` e `tracking:update` na mesma room autorizada `org:${organizationId}:delivery:${deliveryId}`.
- **Validações automatizadas:** `npm run typecheck` (7 workspaces, exit 0), `npm run build` (`driver` e `customer`, exit 0), `npm run test --workspace=backend` (70/70 aprovados).
- **Pendência de homologação:** E2E simultâneo nos 3 navegadores e teste em dispositivo físico com GPS real ainda não executados nesta rodada (subagente `browser` indisponível por `RESOURCE_EXHAUSTED 429`).

### Roteiro Manual E2E (3 Ambientes)
1. Subir Docker (`postgres`, `redis`, `keycloak`), Backend (`:4000`), Web (`:5173`), Customer (`:5174`) e Driver (`:5177`).
2. No **Driver** (`:5177`), aceitar/iniciar uma entrega (`IN_TRANSIT`), abrir a aba `MAPA` e clicar em **"Capturar Posição GPS Real"** (conceder permissão de localização).
3. No **Customer** (`:5174`), abrir a aba de acompanhamento e confirmar o marcador do motorista se movendo no `CustomerLiveMap`.
4. Na **Central Web** (`:5173`), abrir `TrackingPage` e confirmar a mesma posição sincronizada.
5. Testar perda/retorno de rede e conclusão da entrega (`DELIVERED`), confirmando o encerramento do rastreamento.


---

## Viagem Rastreada 1.6.0.3 — Idempotência de Transições e Correção de Headers HTTP (07/12/2026)

### Causa raiz dos erros corrigidos
1. **`Transition from IN_TRANSIT to IN_TRANSIT is not allowed`:** `transitionDeliveryStatus` em `backend/src/modules/delivery/delivery.lifecycle.ts` tratava `currentStatus === targetStatus` como transição inválida (`400 INVALID_TRANSITION`) em casos de duplo clique ou retry.
2. **`Body cannot be empty when content-type is set to 'application/json'`:** `authHeaders()` em `frontend/apps/driver/src/DriverServiceRequestsPanel.tsx` enviava `Content-Type: application/json` incondicionalmente, inclusive em requisições `GET` e `POST` sem `body`.

### Correções aplicadas
- **`backend/src/modules/delivery/delivery.lifecycle.ts`:** adicionada idempotência segura quando `currentStatus === targetStatus`, validando `organizationId`, perfil do `DRIVER` e `DeliveryAssignment` `ACCEPTED`, retornando `{ delivery, event: null, idempotent: true }` sem gerar eventos duplicados.
- **`frontend/apps/driver/src/DriverServiceRequestsPanel.tsx`:** `authHeaders(hasBody = false)` só inclui `Content-Type: application/json` quando `hasBody` é `true`.

### Testes e Pendências
- `npm run test --workspace=backend`: **70 testes aprovados, 0 falhas**.
- `npm run typecheck`: **7 workspaces aprovados**.
- **Pendência:** Homologação manual no navegador (Motorista, Central e Cliente) para confirmar em UI a ausência dos erros em duplo clique e aceite/recusa de solicitações.


---

## Correção Pós-Aceite — Tela de Operação do Driver & Acompanhamento Customer (08/12/2026)

### O que foi corrigido
- **Driver (`frontend/apps/driver/src/App.tsx`):**
  - Integrado `LiveDeliveryMap` diretamente na tela de operação da entrega ativa (`ENTREGA`), exibindo mapa Leaflet, destino, status GPS e botão "Centralizar em mim".
  - Botões operacionais condicionados ao status real: `Iniciar Trânsito` oculto quando já está `IN_TRANSIT`; `Finalizar Entrega` e `Registrar Falha / Encerrar` (`DELIVERY_FAILED` com motivo obrigatório e confirmação) exibidos em `IN_TRANSIT`; nenhuma ação em estados terminais.
  - Card clicável `ENTREGA ATIVA` acima da lista de solicitações.
- **Driver (`frontend/apps/driver/src/DriverServiceRequestsPanel.tsx`):**
  - Solicitações com `expiresAt <= now` exibem `"Expirada"` e não mostram mais `Aceitar` / `Recusar`.
- **Customer (`frontend/apps/customer/src/App.tsx`):**
  - Aba `Acompanhar` (`track`) recarrega `api.listDeliveries({ limit: 20 })` ao ser aberta, corrigindo o falso vazio `"Nenhuma entrega encontrada para sua conta"` após aceite do motorista.
- **Validações:** `npm run typecheck` (7 workspaces, exit 0) e `npm run build --workspace=frontend/apps/driver` (exit 0).


---

## Fechamento Técnico — OIDC + PKCE, Segurança de Produção e Deployments (18/12/2026)

- **Keycloak (`viagem-rastreada-prod`)**: 3 clientes públicos independentes configurados (`viagem-rastreada-web`, `viagem-rastreada-driver`, `viagem-rastreada-customer`) com `Standard Flow: ON` e `PKCE S256` obrigatório.
- **Hardening de Produção (`fc2c5aa`)**: aba manual `Token JWT` ocultada em builds de produção (`!import.meta.env.PROD`) nos 3 aplicativos (`web`, `driver`, `customer`).
- **Portal WEB (`c80360c`)**: `PortalPage.tsx` corrigido para tratar URLs absolutas sem gerar 404.
- **Validações**: `npm test` (111/111), `pkce.security.test.ts` (11/11), 24 testes DOM (24/24), `npm run typecheck` (8/8 workspaces) e 4 builds aprovados.
- **Rollback**: restaurar deployment anterior na Vercel/Railway ou `git revert <hash>` sem alterações destrutivas em bancos/volumes.
