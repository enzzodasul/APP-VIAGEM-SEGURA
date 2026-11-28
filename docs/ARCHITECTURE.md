# Arquitetura — Viagem Segura

## 1. Estratégia
Começar com um monólito modular e processos de trabalho assíncronos, sem microsserviços prematuros. Separar módulos por domínio e extrair serviços somente quando métricas demonstrarem necessidade.

## 2. Aplicações
- Cliente: autenticação, lista de pedidos, detalhe, mapa, status, notificações e privacidade.
- Entregador: autenticação, disponibilidade, entregas atribuídas, navegação, transmissão GPS, conclusão e incidentes.
- Administração: organizações, membros, papéis, entregas, auditoria, suporte e configurações.

## 3. Backend
Fastify + TypeScript. Domínios sugeridos:
- identity (integração OIDC)
- organizations
- memberships / authorization
- customers
- drivers
- deliveries
- tracking
- notifications
- audit
- administration

A API REST gerencia comandos e consultas. Socket.IO distribui atualizações autorizadas em salas privadas. O socket nunca substitui a autorização no backend.

## 4. Dados e isolamento
PostgreSQL como fonte de verdade. PostGIS para consultas geográficas. Toda entidade de negócio deve carregar `organizationId`, quando aplicável. A autorização deve verificar associação do usuário à organização e acesso ao recurso específico. Não confiar em `organizationId` enviado pelo cliente.

Para defesa em profundidade, avaliar PostgreSQL Row-Level Security (RLS), além da autorização na aplicação. Usar usuário de banco sem privilégios administrativos na aplicação.

## 5. Localização
- O app do entregador solicita permissão explícita e explica a finalidade.
- A transmissão só inicia para entrega atribuída e em estado permitido.
- O servidor valida identidade, atribuição, estado, timestamp, precisão, frequência e limites plausíveis.
- O cliente recebe apenas a posição vinculada à própria entrega.
- Localização não é prova absoluta de presença física; considerar spoofing e sinal degradado.
- Parar transmissão ao concluir/cancelar/encerrar a entrega.
- Definir retenção mínima e política de exclusão.

## 6. Escala
Primeira etapa: uma API stateless, PostgreSQL gerenciado, Redis gerenciado, fila gerenciada e armazenamento de objetos privado. Escalar horizontalmente API e gateways Socket.IO com adapter Redis quando necessário. Medir conexões simultâneas, mensagens por segundo, latência, CPU, consultas lentas e custo por entrega.

Não introduzir Kafka, Kubernetes ou microsserviços sem evidência operacional.

## 7. Confiabilidade
- Outbox transacional para eventos que não podem se perder.
- Idempotency keys em comandos críticos.
- Timeouts, retries com backoff e jitter.
- Circuit breakers quando aplicável.
- Health/readiness checks.
- Backups automáticos e testes periódicos de restauração.
- Deploy gradual, rollback e migrações compatíveis.

## 8. Integrações
Provedor de identidade OIDC gerenciado; Google e Apple configurados no provedor. Mapas/rotas escolhidos após avaliar custo, cobertura, licenciamento e experiência. Push via APNs/FCM. E-mail via provedor transacional.

## 9. Ciclo de Vida das Entregas e Atribuição
- Máquina de estados centralizada em `services/api/src/modules/delivery/delivery.lifecycle.ts`: `CREATED → READY → DISPATCHED → IN_TRANSIT → DELIVERED`, além de `CANCELLED` e `DELIVERY_FAILED`.
- Toda transição executa atualização condicional (`where: { id, organizationId, status: currentStatus }`) e cria `DeliveryEvent` na mesma transação Prisma.
- `DRIVER` só pode transicionar entregas com `DeliveryAssignment` `ACCEPTED` vinculada ao seu `DriverProfile` aprovado na mesma organização.
- `securityPin` nunca é retornado nas projeções públicas (`deliveryPublicSelect`).

## 10. Rastreamento GPS, Privacidade (LGPD) e Tempo Real
- **Início da coleta**: apenas `DRIVER` autenticado, com `Membership` `ACTIVE` e `DriverProfile` aprovado e `DeliveryAssignment` `ACCEPTED`, pode iniciar `TrackingSession` quando a entrega está `IN_TRANSIT`.
- **Ingestão**: valida limites geográficos, drift de `capturedAt` (máx. 5 min passado / 30 s futuro), duplicidade (`409`) e intervalo mínimo de 2 s (`429`), usando `receivedAt` do servidor como referência.
- **Consulta pelo cliente**: verifica titularidade (`CustomerProfile`) e `organizationId`; retorna apenas última posição válida, horário, precisão e indicador `isStale` (> 2 min). Sessões encerradas/expiradas ocultam coordenadas em tempo real.
- **Encerramento automático**: transições para `DELIVERED`, `CANCELLED` ou `DELIVERY_FAILED`, bem como remoção/substituição de motorista, encerram `TrackingSession` na mesma transação Prisma. Expiração por inatividade: 30 minutos.
- **Tempo real (`Socket.IO`)**: middleware valida OIDC + `Membership` `ACTIVE`; inscrição (`tracking:subscribe`) verifica titularidade/atribuição e vincula à room `org:{orgId}:delivery:{deliveryId}` gerada pelo servidor; `emitTrackingClosed` notifica e remove sockets ao encerrar.
- **Minimização e retenção**: coordenadas não são emitidas em logs HTTP; política definitiva de retenção/anonimização pós-entrega aguarda definição jurídica/comercial.
