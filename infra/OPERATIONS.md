# Operação e implantação

Antes de produção:
1. Escolher provedor de nuvem e região.
2. Provisionar PostgreSQL gerenciado com PostGIS, Redis e backups.
3. Configurar OIDC, Google e Apple no provedor de identidade.
4. Configurar domínio, TLS, secrets manager e ambientes separados.
5. Configurar logs, métricas, tracing e alertas.
6. Automatizar CI: lint, typecheck, testes, SAST, dependências e secret scanning.
7. Executar testes de carga e testes de isolamento multi-tenant.
8. Testar restauração de backup e rollback.
9. Fazer piloto controlado e revisar métricas antes de escalar.
