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
