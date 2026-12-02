Você está trabalhando no projeto VIAGEM RASTREADA.

PROJETO: C:\app para programação\App-ViagemSegura
REPOSITÓRIO: https://github.com/enzzodasul/APP-VIAGEM-SEGURA.git
BRANCH: main

Faça uma auditoria e correção completa do problema Redis no backend.

CONTEXTO: backend/src/config/env.ts define REDIS_URL como redis://localhost:6379; backend/src/app.ts ativa enableRedis=true por padrão; backend/src/plugins/redis.ts tenta conectar via ioredis. A conexão local falha com ECONNREFUSED, pois Test-NetConnection 127.0.0.1 -Port 6379 confirmou que não há serviço nessa porta. Não existe .env no backend, apenas .env.example e .env.test.example.

OBJETIVO: permitir que o backend funcione normalmente em desenvolvimento sem Redis, mantendo suporte ao Redis nos ambientes que precisarem dele.

TAREFAS:

1. Auditar todos os usos de Redis e identificar dependências reais.
2. Criar REDIS_ENABLED validado corretamente pelo Zod. Não usar Boolean('false'), pois resulta em true.
3. Desativar Redis por padrão em desenvolvimento local, sem comprometer produção.
4. Integrar a configuração ao buildApp, preservando a possibilidade de sobrescrever enableRedis nos testes.
5. Corrigir redis.ts: tratar eventos error, controlar reconexão, não tentar reconectar indefinidamente quando a conexão inicial falhar e Redis for opcional, desconectar o cliente após falha, decorar redis como null quando indisponível/desativado e fechar corretamente no shutdown.
6. Garantir que funcionalidades dependentes obrigatoriamente de Redis não finjam funcionar quando ele estiver indisponível.
7. Verificar Socket.IO, rastreamento GPS, autenticação e entregas sem Redis no modo local.
8. Não instalar Redis desnecessariamente nem remover ioredis.
9. Atualizar .env.example e documentação.
10. Criar/atualizar testes para Redis ativado, desativado e indisponível.

REGRAS: não remover funcionalidades, não enfraquecer autenticação/RBAC/ACL/isolamento por organização, não substituir integrações reais por mocks, não esconder erros de produção, não expor segredos, não modificar .env reais, não refatorar fora do escopo.

VALIDAÇÃO: executar npm run typecheck, npm test e npm run build no workspace correto. Iniciar backend com Redis desativado, verificar porta, endpoint de saúde e ausência de erros repetitivos. Identificar dependências externas de testes e nunca declarar aprovado algo que não foi executado.

GIT: verificar git status antes de alterar, preservar mudanças preexistentes, atualizar README e CHANGELOG, revisar diff, usar commit convencional somente após validação e não fazer push se houver falhas ou alterações não relacionadas.

RELATÓRIO: informar arquivos alterados, causa corrigida, comportamento em desenvolvimento e produção, testes e resultados, bloqueios e hash do commit se criado. Não pedir autorização para decisões técnicas rotineiras. Não inventar resultados.
