# Próximos Passos Operacionais — Viagem Rastreada

## 1. Versão Atual
`1.5.0` (Fases 5.0–6.0.1 concluídas: ServiceRequest, Rede Comercial, Rastreamento GPS/Socket.IO e Chat Persistido)

## 2. Estado Real do Projeto
- **Backend (`backend/`)**: Funcional com Fastify, Prisma, PostgreSQL, Socket.IO e Redis opcional (`REDIS_ENABLED`). 43 testes automatizados aprovados.
- **Painel Web (`frontend/apps/web`)**: Funcional com React + Vite, Login OIDC, Dashboard, Gestão de Entregas, Detalhes e `TrackingPage` com Leaflet + Socket.IO.
- **Apps Mobile (`frontend/apps/driver` e `frontend/apps/customer`)**: Aplicações web/PWA executáveis em React + Vite (não são apps React Native nativos).
- **Licença**: O repositório não possui arquivo `LICENSE` definido.

## 3. Última Etapa Concluída
- **Fase 0 da Versão 1.5.0**: Auditoria completa do repositório, atualização do `README.md`, `package.json`, criação deste documento operacional `proximos-passos.md` e registro da arquitetura do módulo `driver-network`.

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
