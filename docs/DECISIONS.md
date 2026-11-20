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
