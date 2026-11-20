# Requisitos de Segurança

## Referências
Usar OWASP ASVS como catálogo verificável e OWASP API Security Top 10 como revisão de riscos. Complementar com threat modeling e testes independentes.

## Identidade e sessões
- Usar OIDC Authorization Code + PKCE para apps móveis.
- Validar assinatura, issuer, audience, expiração e claims dos tokens.
- Nunca aceitar tokens enviados em query string.
- Guardar tokens em armazenamento seguro do sistema operacional.
- Não armazenar senhas no app.
- Recuperação de senha com token de uso único, expiração curta e resposta neutra.
- MFA obrigatório para administradores; avaliar para entregadores.
- Revogar sessões em eventos de risco e após redefinição de senha conforme política.

## API e dados
- Validar toda entrada com schema (Zod ou equivalente).
- Usar consultas parametrizadas/ORM; proibir concatenação de SQL.
- Limitar tamanho de payload, paginação e frequência.
- Autorização por objeto e organização em toda operação.
- Não confiar em role, tenant ou userId informados no corpo da requisição.
- Sanitizar conteúdo conforme o contexto de saída; validação não substitui escaping.
- Respostas de erro sem stack trace ou dados internos.
- Segredos em secret manager; nunca no Git ou bundle móvel.
- CORS restrito para painel web; CORS não é controle de autorização.

## Localização e privacidade
- Coleta apenas durante entrega autorizada.
- Consentimento e explicação clara.
- Acesso mínimo e auditável.
- TLS em trânsito; criptografia em repouso gerenciada pela infraestrutura.
- Minimização, retenção definida e exclusão segura.
- Nunca expor localização de entregador fora da entrega permitida.
- Considerar LGPD, bases legais, direitos dos titulares e contratos com operadores.

## Operação
- Rate limiting e proteção contra abuso.
- Logs estruturados sem tokens, senhas ou coordenadas desnecessárias.
- Sentry/monitoramento com dados pessoais removidos.
- SAST, dependency scanning, secret scanning e análise de containers.
- Testes de autorização horizontal/vertical e isolamento multi-tenant.
- Plano de resposta a incidentes e restauração de backups.

## Limite
Nenhuma tecnologia garante ausência de vulnerabilidades. Segurança exige atualização contínua, revisão, testes e monitoramento.
