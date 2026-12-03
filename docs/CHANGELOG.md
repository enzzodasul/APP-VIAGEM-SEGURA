# Changelog — Viagem Rastreada

## [1.5.0] - 2026-12-03
### Planejado / Iniciado
- Definição oficial da visão 1.5.0 com redes pessoais e comerciais (`driver-network`).
- Especificação do perfil profissional independente do motorista, convites com QR Code/expiração e privacidade/LGPD.
- Criação de `proximos-passos.md` como documento operacional principal.

## [1.0.0] - 2026-12-02
### Adicionado
- Fundação monorepo modular (`backend`, `frontend/apps/web`, `frontend/apps/driver`, `frontend/apps/customer`, `frontend/packages/*`).
- Autenticação OIDC, RBAC, ACL, isolamento multiempresa, ciclo de vida de entregas, rastreamento GPS e Socket.IO.
- Controle de inicialização opcional do Redis (`REDIS_ENABLED`).
- `TrackingPage.tsx` com Leaflet e Socket.IO em tempo real.
