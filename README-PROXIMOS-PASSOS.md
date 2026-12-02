# VIAGEM RASTREADA

# GUIA OFICIAL DE CONTRIBUIÇÃO, COLABORAÇÃO E PRÓXIMOS PASSOS

**Projeto:** Viagem Rastreada
**Categoria:** Plataforma de gestão e rastreamento de entregas
**Modelo de desenvolvimento:** Colaborativo / Open Source
**Repositório:** https://github.com/enzzodasul/APP-VIAGEM-SEGURA
**Branch principal:** main
**Status:** Em desenvolvimento

---

# 1. SOBRE O PROJETO

O Viagem Rastreada é uma iniciativa de desenvolvimento de uma plataforma independente para gestão e rastreamento de entregas em tempo real.

O projeto nasceu com o objetivo de ajudar empresários locais, pequenos negócios, entregadores independentes e empresas que precisam organizar suas operações logísticas.

A proposta é permitir que:

- Uma pessoa ou empresa solicite uma entrega.
- Um entregador receba e aceite a solicitação.
- O sistema registre a atribuição do serviço.
- O cliente acompanhe o andamento da entrega.
- O entregador compartilhe sua localização durante o percurso.
- As operações permaneçam registradas para consulta e auditoria.

O funcionamento principal da plataforma não dependerá de restaurantes ou marketplaces.

Entretanto, a arquitetura será preparada para futuras integrações com plataformas externas, como Goomer e iFood, respeitando as APIs, permissões e condições disponibilizadas por cada fornecedor.

## 1.1. Propósito da iniciativa open source

Queremos construir uma solução tecnológica que possa gerar valor para negócios locais e, ao mesmo tempo, criar oportunidades de aprendizado e colaboração.

O desenvolvimento estará aberto à participação de:

- Desenvolvedores Backend.
- Desenvolvedores Frontend.
- Desenvolvedores Mobile.
- Estudantes de programação.
- Profissionais de arquitetura de software.
- Especialistas em banco de dados.
- Profissionais de segurança.
- Pessoas interessadas em logística e geolocalização.
- Pessoas que desejam contribuir com documentação, testes e ideias.

Não é necessário ser um profissional experiente para participar.

Contribuições de estudantes e desenvolvedores em início de carreira também são bem-vindas.

---

# 2. PRINCÍPIOS DO PROJETO

Todas as decisões e contribuições devem respeitar os seguintes princípios:

### 2.1. Código organizado

O código deve ser legível, tipado, documentado quando necessário e organizado de acordo com as responsabilidades de cada módulo.

### 2.2. Segurança desde o início

Nenhuma funcionalidade deve enfraquecer autenticação, autorização, isolamento entre empresas ou proteção de dados.

### 2.3. Independência operacional

O núcleo da plataforma deve funcionar sem depender de Goomer, iFood ou qualquer outro fornecedor externo.

### 2.4. Arquitetura evolutiva

A arquitetura deve permitir novas funcionalidades sem exigir reescritas desnecessárias.

### 2.5. Colaboração respeitosa

Todas as pessoas devem ter espaço para apresentar ideias, fazer perguntas, propor melhorias e participar das discussões técnicas.

### 2.6. Transparência

Problemas conhecidos, limitações, decisões arquiteturais e funcionalidades ainda não implementadas devem ser documentados com clareza.

### 2.7. Qualidade acima da velocidade

Não queremos apenas adicionar funcionalidades rapidamente. Queremos construir uma plataforma confiável, sustentável e testável.

---

# 3. ARQUITETURA OFICIAL E DIRETRIZES TÉCNICAS

A arquitetura está sendo desenvolvida como um monólito modular em formato Monorepo.

Essa abordagem permite manter a organização por responsabilidades e evoluir a aplicação sem introduzir prematuramente a complexidade de microserviços.

## 3.1. Backend

Tecnologias principais:

- Node.js
- Fastify
- TypeScript
- Prisma
- PostgreSQL
- Socket.IO
- Redis
- Zod

Diretrizes:

- Manter os módulos de negócio separados.
- Evitar dependências circulares.
- Validar entradas com schemas apropriados.
- Centralizar regras de negócio no backend.
- Não confiar em validações feitas exclusivamente pelo frontend.
- Utilizar transações quando operações relacionadas precisarem ser atômicas.
- Tratar erros de forma consistente.
- Não expor informações internas ou credenciais nas respostas da API.

## 3.2. Frontend Web

Tecnologias principais:

- React
- Vite
- TypeScript
- Cliente compartilhado da API
- Socket.IO Client

Diretrizes:

- Reutilizar componentes compartilhados.
- Manter separação entre interface, serviços e regras de apresentação.
- Evitar duplicação de chamadas HTTP.
- Tratar estados de carregamento, erro e ausência de dados.
- Implementar atualizações em tempo real com controle de conexão.
- Garantir responsividade e acessibilidade.
- Não utilizar dados fictícios para simular funcionalidades reais sem identificação explícita de ambiente de demonstração.

## 3.3. Aplicativos móveis

Aplicações planejadas:

- Aplicativo do entregador.
- Aplicativo do cliente.

Tecnologias previstas:

- Expo.
- React Native.
- TypeScript.

Diretrizes:

- Reutilizar tipos e validações compartilhados quando apropriado.
- Considerar conectividade instável.
- Implementar reconexão e sincronização.
- Tratar permissões de localização.
- Evitar consumo excessivo de bateria.
- Priorizar segurança durante o uso em deslocamento.
- Não incentivar o entregador a interagir com o celular enquanto estiver conduzindo.

## 3.4. Banco de dados

PostgreSQL será a fonte principal de persistência.

Diretrizes:

- Preservar integridade referencial.
- Criar índices conforme os padrões reais de consulta.
- Evitar consultas desnecessariamente pesadas.
- Utilizar paginação em listagens.
- Documentar alterações importantes no schema.
- Preservar o histórico das operações relevantes.
- Considerar estratégias de retenção e arquivamento para dados GPS.

## 3.5. Comunicação em tempo real

Socket.IO será utilizado para comunicação entre backend e aplicações conectadas.

Diretrizes:

- Utilizar salas e canais privados conforme as permissões.
- Validar a identidade do usuário antes de permitir conexões protegidas.
- Validar autorização antes de permitir entrada em salas.
- Não transmitir informações de outras empresas.
- Evitar eventos desnecessários.
- Tratar desconexões e reconexões.
- Manter persistência dos eventos importantes.
- Permitir sincronização do estado após perda de conexão.

WebSocket não substitui o banco de dados e não deve ser tratado como mecanismo de persistência.

## 3.6. Redis e processamento assíncrono

Redis poderá apoiar:

- Cache.
- Distribuição de eventos.
- Comunicação entre instâncias.
- Processamento e coordenação de tarefas, conforme a evolução da arquitetura.

Filas e workers poderão ser introduzidos quando houver necessidade comprovada.

Não adicionar infraestrutura sem justificar sua necessidade e documentar seu funcionamento.

---

# 4. REGRAS OBRIGATÓRIAS DE SEGURANÇA

A segurança é responsabilidade de todas as pessoas que contribuem.

Nenhuma contribuição será considerada adequada se introduzir vulnerabilidades ou enfraquecer os controles existentes.

## 4.1. Dados e credenciais

É proibido enviar ao GitHub:

- Arquivos `.env` reais.
- Senhas.
- Tokens de autenticação.
- Chaves privadas.
- Credenciais de serviços externos.
- Dados pessoais reais utilizados em testes.
- Informações confidenciais de clientes ou empresas.

Utilize arquivos `.env.example` com valores demonstrativos.

## 4.2. Autenticação e autorização

Toda operação protegida deve verificar a identidade e as permissões do usuário.

Não remover ou contornar:

- Autenticação.
- RBAC.
- ACL.
- Controle de acesso por organização.
- Validação de propriedade das entregas.
- Proteções de rotas e eventos.

## 4.3. Multi-tenancy

O isolamento entre empresas é um requisito fundamental.

Uma organização não pode consultar, alterar ou receber eventos pertencentes a outra organização sem autorização explícita.

Toda contribuição que afete consultas, entregas, usuários, atribuições ou eventos deve considerar o contexto organizacional.

## 4.4. Rastreamento GPS

Dados de localização são informações sensíveis do ponto de vista operacional e de privacidade.

As implementações devem:

- Respeitar as permissões de localização.
- Evitar exposição pública de coordenadas.
- Restringir o acesso aos participantes autorizados.
- Validar os dados recebidos.
- Evitar armazenar informações desnecessárias.
- Considerar políticas de retenção.
- Proteger as sessões de rastreamento.

## 4.5. Comunicação em tempo real

Nunca transmitir eventos privados indiscriminadamente.

Toda sala, inscrição ou emissão de evento deve respeitar a autorização do usuário e o contexto da entrega.

---

# 5. COMO COMEÇAR A CONTRIBUIR

Qualquer pessoa pode conhecer o projeto, acompanhar sua evolução e propor melhorias.

## 5.1. Primeiro acesso

1. Acesse o repositório:

    https://github.com/enzzodasul/APP-VIAGEM-SEGURA

2. Leia o README.md.

3. Consulte este documento.

4. Confira o roadmap e a documentação em `docs/`.

5. Analise as Issues abertas antes de iniciar uma implementação.

## 5.2. Preparar o ambiente

Requisitos:

- Git.
- Node.js em versão compatível com o projeto.
- npm.
- Docker e Docker Compose, quando necessários.
- PostgreSQL.
- Redis, conforme a configuração do ambiente.
- Editor de código de sua preferência.

Clone o repositório:

```bash
git clone https://github.com/enzzodasul/APP-VIAGEM-SEGURA.git
```

Entre na pasta:

```bash
cd APP-VIAGEM-SEGURA
```

Instale as dependências:

```bash
npm install
```

Configure as variáveis de ambiente utilizando os arquivos de exemplo.

Nunca utilize credenciais de produção em ambientes locais.

Consulte o `docs/GUIA_DO_DESENVOLVEDOR.md` para obter instruções atualizadas de execução.

---

# 6. FLUXO DE CONTRIBUIÇÃO COM GIT E GITHUB

Para preservar a estabilidade da branch principal, as contribuições devem acontecer por meio de branches e Pull Requests.

## 6.1. Não trabalhar diretamente na main

A branch `main` deve representar a versão integrada do projeto.

Colaboradores devem criar branches próprias para suas alterações.

Exemplos:

```bash
git checkout main
git pull origin main
```

Criar uma branch:

```bash
git checkout -b feat/nome-da-funcionalidade
```

Outros exemplos:

```text
feat/real-time-notifications
fix/delivery-status-validation
docs/update-developer-guide
test/delivery-service
refactor/tracking-module
```

## 6.2. Padrão de commits

Utilizar Conventional Commits.

Formatos recomendados:

```text
feat: adiciona nova funcionalidade
fix: corrige comportamento
docs: atualiza documentação
test: adiciona ou ajusta testes
refactor: reorganiza implementação
perf: melhora desempenho
build: ajusta configuração de build
ci: atualiza integração contínua
chore: manutenção geral
```

Exemplos:

```bash
git commit -m "feat(tracking): adiciona atualização de localização"
```

```bash
git commit -m "fix(delivery): corrige validação de atribuição"
```

```bash
git commit -m "docs: atualiza guia de contribuição"
```

## 6.3. Enviar contribuição

```bash
git push -u origin feat/nome-da-funcionalidade
```

Depois, abra um Pull Request no GitHub direcionado à branch `main`.

Não realizar push forçado na branch principal.

Não sobrescrever alterações de outras pessoas.

Não utilizar comandos destrutivos sem compreender seus efeitos.

---

# 7. PADRÃO PARA PULL REQUESTS

Todo Pull Request deve apresentar informações suficientes para permitir uma revisão técnica.

## 7.1. Informações obrigatórias

O Pull Request deve explicar:

- Qual problema está sendo resolvido?
- Qual funcionalidade foi implementada?
- Quais arquivos ou módulos foram alterados?
- Como a implementação foi testada?
- Existem impactos na arquitetura?
- Existem alterações no banco de dados?
- Existem mudanças de segurança ou permissões?

## 7.2. Checklist de Pull Request

Antes de solicitar revisão:

- [ ] A alteração está dentro do escopo proposto.
- [ ] O código segue os padrões do projeto.
- [ ] Não foram adicionadas credenciais.
- [ ] As validações necessárias foram implementadas.
- [ ] Os testes relevantes foram executados.
- [ ] O TypeScript está sem erros.
- [ ] O build foi verificado, quando aplicável.
- [ ] A documentação foi atualizada, quando necessário.
- [ ] O isolamento entre organizações foi preservado.
- [ ] Não foram removidas proteções existentes.
- [ ] O diff foi revisado.

Pull Requests incompletos poderão receber solicitações de ajustes antes da integração.

---

# 8. PADRÃO DE TESTES E QUALIDADE

Toda nova funcionalidade deve considerar testes.

Sempre que possível, incluir:

- Testes unitários.
- Testes de integração.
- Testes de autorização.
- Testes de validação.
- Testes de fluxos críticos.
- Testes de regressão.

Verificações disponíveis na raiz, conforme os scripts configurados:

```bash
npm run typecheck
npm run build
npm test
```

Para alterações no banco:

- Verificar o schema Prisma.
- Conferir as migrações.
- Validar a integridade dos dados.
- Evitar operações destrutivas.
- Documentar alterações incompatíveis.

Não afirmar que uma funcionalidade está concluída sem executar as verificações aplicáveis.

---

# 9. COMO PROPOR NOVAS FUNCIONALIDADES

Antes de implementar uma funcionalidade grande, abra uma Issue descrevendo a proposta.

Uma boa Issue deve conter:

**Título:** nome objetivo da funcionalidade.

**Problema:** qual necessidade existe?

**Objetivo:** o que deve ser alcançado?

**Escopo:** o que será implementado?

**Critérios de aceitação:** como saberemos que está funcionando?

**Impactos:** existem mudanças no backend, frontend, banco ou infraestrutura?

**Testes:** quais cenários precisam ser validados?

Evite implementar grandes mudanças arquiteturais sem discussão prévia.

Pequenas correções e melhorias localizadas podem ser propostas diretamente por Pull Request, desde que respeitem as regras do projeto.

---

# 10. ORGANIZAÇÃO DAS ISSUES

As tarefas podem ser organizadas por categorias.

Sugestões de labels:

### Tipo de trabalho

```text
feature
bug
documentation
refactor
testing
security
performance
architecture
```

### Área técnica

```text
backend
frontend
mobile
database
realtime
tracking
infrastructure
integrations
```

### Prioridade

```text
priority: critical
priority: high
priority: medium
priority: low
```

### Participação

```text
good first issue
help wanted
community contribution
```

Essas labels são uma proposta de organização e deverão ser criadas no GitHub conforme a necessidade.

---

# 11. ROADMAP DE EVOLUÇÃO

O desenvolvimento será dividido em etapas.

## Etapa 1 — Fundação da plataforma

- [x] Estrutura inicial do monorepo.
- [x] Fundação inicial do backend.
- [x] Modelagem inicial de autenticação.
- [x] Estrutura inicial de organizações.
- [x] Base de gerenciamento de entregas.
- [x] Fundação inicial de rastreamento GPS.
- [x] Gateway inicial Socket.IO.

## Etapa 2 — Consolidação do tempo real

- [ ] Consolidar comunicação entre backend e painel.
- [ ] Implementar atualizações em tempo real nas telas necessárias.
- [ ] Implementar reconexão e sincronização.
- [ ] Revisar autorização de salas e eventos.
- [ ] Validar o comportamento em conexões instáveis.

## Etapa 3 — Experiência dos usuários

- [ ] Evoluir o painel administrativo.
- [ ] Desenvolver o aplicativo do entregador.
- [ ] Desenvolver o aplicativo do cliente.
- [ ] Implementar fluxos completos de solicitação e aceitação.
- [ ] Evoluir a experiência de rastreamento.

## Etapa 4 — Confiabilidade e escala

- [ ] Consolidar histórico de eventos.
- [ ] Consolidar auditoria.
- [ ] Evoluir processamento assíncrono.
- [ ] Implementar monitoramento.
- [ ] Revisar índices e consultas.
- [ ] Avaliar estratégias de retenção de dados GPS.
- [ ] Executar testes de carga.
- [ ] Validar escalabilidade horizontal.

## Etapa 5 — Integrações externas

- [ ] Definir contratos internos de integração.
- [ ] Desenvolver estrutura de adaptadores.
- [ ] Estudar APIs e webhooks disponíveis.
- [ ] Avaliar integração com Goomer.
- [ ] Avaliar integração com iFood.
- [ ] Implementar sincronização de pedidos quando autorizada.

## Etapa 6 — Comunidade e maturidade open source

- [ ] Definir e adicionar licença.
- [ ] Publicar política de contribuição.
- [ ] Criar Código de Conduta.
- [ ] Criar política de segurança.
- [ ] Criar templates de Issues.
- [ ] Criar template de Pull Request.
- [ ] Configurar verificações automatizadas no GitHub Actions.
- [ ] Organizar primeiras tarefas para colaboradores.
- [ ] Documentar decisões arquiteturais.

Os itens do roadmap representam objetivos de desenvolvimento e devem ser atualizados conforme a implementação real.

---

# 12. DOCUMENTAÇÃO E DECISÕES ARQUITETURAIS

Decisões importantes devem ser registradas em `docs/adr/`.

Um ADR (Architecture Decision Record) deve conter:

- Contexto do problema.
- Decisão tomada.
- Alternativas consideradas.
- Consequências positivas.
- Limitações e riscos.
- Data da decisão.

Exemplos de decisões que merecem documentação:

- Escolha do monólito modular.
- Estratégia de comunicação com Socket.IO.
- Utilização do Redis.
- Organização do histórico de eventos.
- Estratégia de multi-tenancy.
- Integrações externas.
- Estratégia de armazenamento de GPS.

Não modificar decisões arquiteturais relevantes sem documentar os motivos.

---

# 13. CÓDIGO DE CONDUTA

Queremos manter um ambiente respeitoso, colaborativo e acolhedor.

São esperadas as seguintes atitudes:

- Respeitar todas as pessoas.
- Evitar discriminação e assédio.
- Manter discussões técnicas construtivas.
- Aceitar revisões e sugestões.
- Explicar discordâncias com argumentos.
- Respeitar o trabalho dos colaboradores.
- Evitar ataques pessoais.
- Dar crédito às contribuições de outras pessoas.

Não serão aceitos comportamentos abusivos, ofensivos, discriminatórios ou que prejudiquem a participação da comunidade.

Problemas de conduta devem ser comunicados aos mantenedores do projeto.

---

# 14. SEGURANÇA E COMUNICAÇÃO DE VULNERABILIDADES

Vulnerabilidades não devem ser divulgadas publicamente antes de uma avaliação responsável.

Caso identifique uma falha de segurança:

1. Não explore a vulnerabilidade contra sistemas ou dados de terceiros.
2. Não publique credenciais ou informações privadas.
3. Reúna informações técnicas suficientes para explicar o problema.
4. Entre em contato com os mantenedores por um canal privado de segurança, quando disponibilizado.
5. Aguarde a avaliação antes de divulgar detalhes exploráveis.

Uma política formal de segurança deverá ser publicada no arquivo `SECURITY.md`.

---

# 15. LICENÇA E DIREITOS DE USO

O repositório é público e a intenção é desenvolver o Viagem Rastreada como uma iniciativa open source.

Entretanto, a licença ainda precisa ser definida e adicionada ao repositório.

A publicação de código em um repositório público, por si só, não concede automaticamente permissão irrestrita para reutilizar, modificar ou redistribuir o código.

Antes de declarar formalmente o projeto como open source, é necessário:

1. Definir a licença adequada.
2. Adicionar o arquivo `LICENSE` na raiz.
3. Documentar a licença no README.
4. Garantir que dependências e contribuições sejam compatíveis com ela.

A licença deverá ser escolhida considerando os objetivos de distribuição, colaboração e evolução do produto.

Nenhum colaborador deve presumir permissões que ainda não foram formalizadas.

---

# 16. GOVERNANÇA DO PROJETO

O projeto terá uma organização colaborativa.

Os mantenedores serão responsáveis por:

- Preservar a arquitetura.
- Revisar contribuições.
- Avaliar mudanças importantes.
- Manter a branch principal estável.
- Organizar o roadmap.
- Documentar decisões.
- Tratar problemas de segurança.
- Incentivar a participação da comunidade.

Colaboradores poderão:

- Abrir Issues.
- Propor melhorias.
- Implementar funcionalidades.
- Corrigir problemas.
- Melhorar documentação.
- Criar testes.
- Participar das discussões técnicas.

A integração de alterações na branch principal dependerá de revisão e dos critérios de qualidade do projeto.

---

# 17. COMO AJUDAR MESMO SEM ESCREVER CÓDIGO

Nem toda contribuição precisa envolver programação.

Você também pode ajudar:

- Testando o sistema.
- Identificando problemas de usabilidade.
- Sugerindo melhorias.
- Revisando documentação.
- Propondo funcionalidades.
- Compartilhando o projeto.
- Apresentando necessidades reais de pequenos negócios.
- Ajudando a validar fluxos de entrega.

A participação da comunidade é importante para que o produto evolua de acordo com necessidades reais.

---

# 18. COMPROMISSO COM A COMUNIDADE

O Viagem Rastreada não pretende ser apenas mais um projeto de demonstração.

A proposta é construir uma solução que possa evoluir, ser testada em cenários reais e ajudar empresas e profissionais que precisam de ferramentas de gestão de entregas.

Queremos aprender, compartilhar conhecimento, melhorar a arquitetura e desenvolver uma plataforma útil.

Toda contribuição, desde uma correção simples até uma discussão arquitetural, pode ajudar o projeto a avançar.

---

# 19. PARTICIPE DO PROJETO

**Repositório oficial:**

https://github.com/enzzodasul/APP-VIAGEM-SEGURA

Se você é desenvolvedor, estudante, profissional de tecnologia ou simplesmente acredita na proposta, venha conhecer o projeto.

Abra uma Issue, apresente uma ideia, sugira uma melhoria ou envie seu primeiro Pull Request.

**Código aberto. Construção colaborativa. Tecnologia a serviço de quem empreende.**

---

**Viagem Rastreada — Guia de Contribuição e Próximos Passos.**
