# Architecture Decision Records (ADR)

## ADR-001 — Monólito modular
Status: Aceito.
Motivo: menor custo operacional e menor complexidade inicial; fronteiras de domínio permitem evolução.

## ADR-002 — PostgreSQL como fonte de verdade
Status: Aceito.
Motivo: transações, integridade relacional e suporte geoespacial via PostGIS.

## ADR-003 — Redis não é fonte de verdade
Status: Aceito.
Motivo: usar para cache, presença, rate limits e distribuição de eventos efêmeros; persistência de negócio permanece no PostgreSQL.

## ADR-004 — OIDC gerenciado
Status: Proposto.
Motivo: reduzir risco de implementar armazenamento de senha, recuperação, MFA e federação social internamente. Provedor e custos devem ser aprovados antes da produção.

## ADR-005 — Multi-tenant desde o início
Status: Aceito.
Motivo: produto comercial para múltiplas organizações; isolamento obrigatório em todas as camadas.

## ADR-006 — Máquina de estados centralizada, eventos atômicos e concorrência otimista
Status: Aceito.
Motivo: toda transição de `DeliveryStatus` e registro de `DeliveryEvent` ocorre dentro de `prisma.$transaction` com `updateMany` condicional no estado de origem (`409 Conflict` em concorrência). Atribuições de `DeliveryAssignment` usam isolamento `Serializable` e validam `Membership` `ACTIVE` (`DRIVER`) e `DriverProfile` aprovado na mesma organização.

## ADR-007 — Sessões de rastreamento GPS explícitas, minimização e rooms Socket.IO server-side
Status: Aceito.
Motivo: amostras `LocationSample` exigem `TrackingSession` `ACTIVE` vinculada a uma entrega `IN_TRANSIT` e ao `DriverProfile` atribuído (`ACCEPTED`). Coordenadas não são expostas após encerramento/expiração (`CLOSED`/`EXPIRED`), nem registradas em logs. Rooms Socket.IO (`org:{orgId}:delivery:{deliveryId}`) são calculadas exclusivamente no servidor após autenticação OIDC e verificação de titularidade. Retenção/expurgo definitivo de amostras históricas depende de definição jurídica/LGPD antes de produção.
