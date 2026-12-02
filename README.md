Viagem Rastreada
Plataforma open source de gestão e rastreamento de entregas em tempo
real.
Estrutura lógica planejada:
App-ViagemSegura/
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── plugins/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── organizations/
│   │   │   ├── users/
│   │   │   ├── deliveries/
│   │   │   ├── assignments/
│   │   │   ├── tracking/
│   │   │   ├── events/
│   │   │   └── integrations/
│   │   └── server.ts
│   ├── prisma/
│   └── tests/
│
├── frontend/
│   ├── apps/
│   │   ├── web/                 # Painel web React + Vite
│   │   ├── driver/              # App do entregador (Expo / React Native)
│   │   └── customer/            # App do cliente (Expo / React Native)
│   │
│   └── packages/
│       ├── api-client/          # Cliente HTTP e Socket.IO compartilhado
│       ├── shared-types/        # Tipos compartilhados
│       ├── shared-validation/   # Schemas e validações Zod
│       └── ui/                  # Design System compartilhado
│
├── infra/
│   ├── docker/
│   └── compose.yaml
│
├── docs/
│   ├── arquitetura/
│   ├── adr/
│   ├── API/
│   ├── GUIA_DO_DESENVOLVEDOR.md
│   ├── ROADMAP.md
│   └── CHANGELOG.md
│
├── package.json
└── README.md
A árvore acima representa a organização-alvo. Pastas e módulos podem
ainda não existir ou estar parcialmente implementados na versão atual
do repositório. Consulte o código e a documentação antes de assumir
que um componente está pronto.

Tecnologias
  Área                                Tecnologia
  Backend                             Node.js, Fastify e TypeScript

  ORM                                 Prisma

  Banco de dados                      PostgreSQL

  Comunicação em tempo real           Socket.IO / WebSocket

  Cache e distribuição                Redis

  Validação                           Zod

  Frontend web                        React, Vite e TypeScript

  Aplicativos móveis                  Expo e React Native (planejados)
Infraestrutura local                Docker Compose (PostgreSQL/PostGIS
e Redis, conforme configuração)

O Viagem Rastreada é uma iniciativa open source para conectar
pessoas, entregadores e empresas por meio de uma plataforma independente
de logística. A proposta é permitir que uma pessoa ou empresa solicite
uma entrega, que um entregador aceite o serviço e que os envolvidos
autorizados acompanhem o andamento da operação.

O projeto está sendo desenvolvido com foco em pequenos e médios
negócios, empresários locais e entregadores independentes, sem depender
de plataformas externas para funcionar. Futuramente, a arquitetura
poderá receber integrações com sistemas de pedidos e comércio, como
Goomer e iFood, conforme as APIs, permissões e condições técnicas
disponibilizadas por cada fornecedor.
Status do projeto: em desenvolvimento. Este README apresenta a
arquitetura-alvo e diferencia os componentes existentes daqueles
planejados. Recursos descritos como planejados não devem ser
considerados disponíveis em produção.

Sumário
- Visão do produto
- Princípios de arquitetura
- Arquitetura-alvo
- Fluxo de uma entrega
- Comunicação em tempo real
- Dados, histórico e GPS
- Integrações externas
- Estrutura do monorepo
- Tecnologias
- Estado de implementação
- Executar localmente
- Comandos da raiz
- Documentação
- Segurança e confiabilidade
- Roadmap arquitetural
- Como contribuir
- Licença
Visão do produto
O Viagem Rastreada começa como uma plataforma independente de entregas:
1. Uma pessoa ou empresa cria uma solicitação.
2. O sistema disponibiliza a solicitação para entregadores elegíveis.
3. Um entregador aceita o serviço.
4. O cliente acompanha o andamento e, quando disponível, a localização
   do entregador.
5. A operação é concluída e seu histórico permanece registrado.
A plataforma deverá atender diferentes organizações, com separação de
dados e permissões por empresa. O núcleo de entregas não dependerá de
restaurantes ou de integrações externas: conectores com plataformas de
terceiros serão módulos adicionais.
Objetivos
- Simplificar a contratação e o acompanhamento de entregas.
- Oferecer ferramentas acessíveis a negócios locais e entregadores
  independentes.
- Disponibilizar atualizações operacionais em tempo real.
- Manter histórico confiável das operações.
- Evoluir com uma arquitetura modular, segura e preparada para
  crescer.
- Permitir contribuições da comunidade open source.
Princípios de arquitetura
A direção arquitetural do projeto é um monólito modular, organizado
por domínios e contratos bem definidos.

Essa abordagem mantém a operação e o desenvolvimento mais simples no
estágio atual, sem impedir que módulos específicos sejam extraídos para
serviços independentes quando houver necessidade comprovada.

Princípios adotados:
- Independência: o fluxo principal de entregas funciona sem
  Goomer, iFood ou qualquer outro fornecedor.
- Separação por domínio: entregas, usuários, organizações,
  rastreamento e integrações possuem responsabilidades próprias.
- Multiempresa: operações e consultas devem respeitar o contexto
  da organização e as permissões do usuário.
- Tempo real: eventos são enviados aos clientes conectados sem
  exigir atualização manual da página.
- Persistência: o banco de dados é a fonte confiável do estado e
  do histórico.
- Processamento assíncrono: tarefas demoradas ou que não precisam
  bloquear a API poderão ser processadas por workers.
- Evolução gradual: novas tecnologias e serviços serão
  introduzidos quando os requisitos e testes justificarem sua adoção.
Arquitetura-alvo
Visão lógica simplificada:
┌─────────────────────────────────────────────────────────────┐
│                         CLIENTES                             │
│          Painel Web · App Entregador · App Cliente            │
│            Integrações externas · GPS/Dispositivos            │
└──────────────────────────────┬──────────────────────────────┘
                               │
                  HTTP API / Socket.IO
                               │
┌──────────────────────────────▼──────────────────────────────┐
│                    BACKEND FASTIFY                           │
│                                                              │
│  Autenticação e autorização                                  │
│  Organizações e membros                                      │
│  Solicitações e ciclo de vida das entregas                   │
│  Atribuição de entregadores                                  │
│  Rastreamento e sessões GPS                                  │
│  Eventos e notificações                                      │
│  Adaptadores de integração                                   │
└───────────────┬───────────────────────┬──────────────────────┘
                │                       │
       ┌────────▼────────┐     ┌────────▼────────┐
       │   PostgreSQL    │     │      Redis      │
       │ Dados duráveis  │     │ Cache, presença │
       │ e histórico     │     │ e distribuição  │
       └─────────────────┘     └─────────────────┘
                │
       ┌────────▼────────────────────────────────┐
       │ Processamento assíncrono / Workers       │
       │ (evolução planejada conforme a demanda)  │
       └─────────────────────────────────────────┘
Componentes e responsabilidades
  Componente                          Responsabilidade
  Backend Fastify                     API, regras de negócio,
autenticação e autorização

  Socket.IO                           Comunicação em tempo real entre
servidor e clientes

  PostgreSQL                          Persistência de usuários,
organizações, entregas e histórico

  Prisma                              Acesso tipado ao banco de dados

  Redis                               Cache e suporte à distribuição de
eventos entre instâncias

  Workers e filas                     Processamento assíncrono, quando
necessário

  Adaptadores                         Comunicação isolada com plataformas
e serviços externos
Aplicações web/mobile               Interfaces específicas para gestão,
entregadores e clientes
Importante: Redis não substitui o PostgreSQL. Eventos críticos e
dados de negócio precisam ser persistidos; a comunicação em tempo real é
um mecanismo de atualização, não a fonte definitiva dos dados.

A arquitetura não assume uma capacidade específica de usuários ou
entregas simultâneas. Capacidade e limites deverão ser estabelecidos por
testes de carga no ambiente de infraestrutura escolhido.
Fluxo de uma entrega
O fluxo principal deve permanecer independente de qualquer plataforma de
terceiros:
Solicitação criada
       │
       ▼
Validação e persistência
       │
       ▼
Entregadores elegíveis notificados
       │
       ▼
Entregador aceita a solicitação
       │
       ▼
Backend valida a disponibilidade
       │
       ▼
Entrega atribuída
       │
       ▼
Coleta e deslocamento
       │
       ▼
Atualizações de localização
       │
       ▼
Entrega concluída
       │
       ▼
Histórico preservado
As transições de estado devem ser validadas no backend. A interface não
pode definir sozinha que uma entrega foi aceita, atribuída ou concluída.
Comunicação em tempo real
A comunicação em tempo real será baseada em Socket.IO, utilizando
WebSocket quando disponível e os mecanismos de fallback suportados pela
biblioteca.

O objetivo é evitar polling frequente como mecanismo principal de
atualização das telas.

Exemplos de eventos de domínio:
  Evento                              Finalidade
  delivery.created                  Nova solicitação criada

  delivery.accepted                 Solicitação aceita por um
entregador

  delivery.assigned                 Entregador atribuído

  delivery.status_changed           Estado da entrega alterado

  tracking.location_updated         Nova posição de rastreamento
disponível
delivery.completed                Entrega concluída
Os nomes acima representam o contrato lógico proposto; os nomes
efetivamente implementados devem ser documentados no contrato de eventos
do backend.
Regras de tempo real
- Autenticar a conexão e autorizar cada inscrição em sala.
- Isolar salas por entrega e organização.
- Enviar apenas os dados necessários para cada atualização.
- Não transmitir informações pessoais ou operacionais a usuários sem
  permissão.
- Implementar reconexão e sincronização do estado após períodos
  offline.
- Persistir eventos importantes antes de tratá-los como confirmados.
- Não depender exclusivamente da entrega de mensagens pelo Socket.IO.
Para múltiplas instâncias do backend, Redis poderá ser utilizado para
distribuir eventos entre instâncias. A configuração de produção deverá
validar o adapter, a estratégia de sessões e o comportamento de
reconexão.
Dados, histórico e GPS
O PostgreSQL é a fonte persistente dos dados de negócio.

A arquitetura diferencia:
- Estado atual: situação atual da entrega, responsável e dados
  operacionais.
- Histórico de eventos: mudanças de estado e acontecimentos
  relevantes.
- Auditoria: registro de ações importantes realizadas por usuários
  e serviços.
- Telemetria GPS: amostras de localização recebidas durante uma
  sessão de rastreamento.
O histórico deve ser consultável com paginação e índices adequados. O
crescimento de amostras GPS deverá ser acompanhado; particionamento,
políticas de retenção e arquivamento poderão ser adotados quando o
volume justificar.
Rastreamento
O rastreamento poderá receber posições do aplicativo do entregador e, em
uma etapa futura, de dispositivos GPS físicos.

O backend deverá validar sessão, identidade, vínculo com a entrega,
formato e limites dos dados recebidos. Coordenadas não devem ser aceitas
como prova suficiente de autorização.

A frequência de envio e distribuição de posições deverá considerar
conectividade, consumo de bateria, precisão necessária e volume de
tráfego.
Integrações externas
O núcleo do produto não depende de integrações. Quando necessário,
fornecedores externos serão conectados por adaptadores independentes.

Exemplos de integrações futuras:
- Sistemas de pedidos e delivery, como Goomer e iFood.
- Sistemas de gestão e comércio.
- Provedores de mapas e geocodificação.
- Serviços de notificação.
- Rastreadores GPS físicos.
Diretrizes para integrações
- Não colocar regras específicas de um fornecedor dentro do núcleo de
  entregas.
- Normalizar pedidos externos para um modelo interno comum.
- Validar assinatura e origem de webhooks, quando oferecidas pelo
  fornecedor.
- Implementar idempotência para evitar pedidos duplicados.
- Registrar falhas e permitir reprocessamento seguro.
- Respeitar limites, contratos, permissões e documentação oficial de
  cada API.
A disponibilidade de cada integração depende dos recursos oficialmente
oferecidos pelo respectivo fornecedor.
Estrutura do monorepo
Estado de implementação
O projeto está em desenvolvimento. A lista abaixo separa a fundação já
presente no código analisado dos próximos passos arquiteturais; ela não
representa uma certificação de prontidão para produção.
Fundação identificada no projeto
- Backend Fastify com TypeScript.
- Prisma e schema PostgreSQL.
- Estrutura de autenticação, contexto organizacional e permissões
  (RBAC/ACL).
- Operações e ciclo de vida de entregas.
- Registro de eventos de entrega e atribuições.
- Estrutura de sessões de rastreamento e amostras de localização.
- Gateway Socket.IO no backend.
- Aplicação web administrativa em React, Vite e TypeScript.
- Pacotes compartilhados para cliente de API e validações.
Evoluções planejadas
- Consolidar a comunicação Socket.IO entre backend, painel e
  aplicativos.
- Implementar sincronização segura após reconexões.
- Evoluir o processamento assíncrono com filas e workers quando
  necessário.
- Definir estratégia de escala horizontal e distribuição de eventos.
- Aprimorar ingestão, retenção e consulta de telemetria GPS.
- Implementar os aplicativos móveis de cliente e entregador.
- Criar adaptadores para integrações externas.
- Adicionar métricas, logs estruturados, tracing e testes de carga.
- Documentar limites operacionais com base em medições reais.
Executar localmente
Os comandos abaixo correspondem ao fluxo de desenvolvimento previsto.
Antes de executar, confira os scripts disponíveis nos package.json e
as variáveis exigidas pelos arquivos .env.example.
Pré-requisitos
- Node.js em versão compatível com o projeto.
- npm.
- Docker Desktop, caso utilize os serviços locais por Docker.
- PostgreSQL.
- Redis, quando habilitado na configuração local.
Instalação
Na raiz do repositório:
npm install
Configure as variáveis de ambiente seguindo os arquivos de exemplo e o
guia:
backend/.env.example
Não compartilhe arquivos .env nem credenciais reais.
Serviços de infraestrutura
Se a configuração Docker do projeto estiver disponível:
docker compose -f infra/compose.yaml up -d
Confirme que PostgreSQL e, quando habilitado, Redis estão disponíveis
antes de iniciar os serviços que dependem deles.
Back-end
Em um terminal:
cd backend
npm run dev
Porta local prevista: 4000.
Front-end Web
Em outro terminal:
cd frontend/apps/web
npm run dev
Porta local prevista: 5173.
Comandos da raiz
Os scripts podem variar conforme a versão atual do monorepo. Confira o
package.json da raiz antes de executar.
npm install
npm run prisma:generate
npm run typecheck
npm run build
npm test
Comandos individuais também podem existir nos workspaces. Consulte seus
respectivos package.json.
Documentação
- [Guia do Desenvolvedor](docs/GUIA_DO_DESENVOLVEDOR.md) ---
  configuração do ambiente e execução local.
- docs/arquitetura/ --- visão técnica e diagramas da arquitetura.
- docs/adr/ --- decisões arquiteturais e suas justificativas.
- docs/ROADMAP.md --- etapas planejadas do produto.
- docs/CHANGELOG.md --- histórico de alterações relevantes.
Documentos ainda não existentes deverão ser criados conforme a
arquitetura for consolidada.
Segurança e confiabilidade
Segurança é requisito central, especialmente por se tratar de uma
plataforma multiempresa com dados de clientes, entregadores e operações.

Diretrizes:
- Aplicar autenticação e autorização no backend.
- Validar permissões por organização e por recurso.
- Garantir isolamento entre organizações em todas as consultas e
  operações.
- Validar payloads HTTP, eventos Socket.IO e dados de localização.
- Não expor tokens, senhas, PINs ou segredos em logs e respostas.
- Armazenar segredos apenas em variáveis de ambiente ou serviços
  próprios de segredo.
- Aplicar rate limiting e controles contra abuso nos endpoints
  sensíveis.
- Registrar ações relevantes para auditoria.
- Testar concorrência na aceitação e atribuição de entregas para
  impedir dupla atribuição.
- Tratar falhas de rede, reconexões e indisponibilidade de serviços
  externos.
Roadmap arquitetural
1. Consolidar a fundação: API, autenticação, multiempresa, ciclo de
   vida das entregas e persistência.
2. Consolidar o tempo real: eventos Socket.IO, salas autorizadas,
   reconexão e sincronização.
3. Completar as experiências: painel web e aplicativos de cliente e
   entregador.
4. Fortalecer rastreamento: ingestão GPS, histórico, monitoramento
   e políticas de retenção.
5. Adicionar processamento assíncrono: filas e workers para tarefas
   que não devem bloquear a API.
6. Criar integrações: adaptadores independentes para plataformas
   externas.
7. Medir e escalar: observabilidade, testes de carga, otimização e
   escala horizontal conforme métricas reais.
A ordem poderá ser ajustada conforme riscos, dependências e resultados
dos testes.
Como contribuir
O Viagem Rastreada quer crescer com a participação da comunidade.

Você pode contribuir com:
- Código e correções.
- Testes automatizados.
- Melhorias de documentação.
- Revisões de arquitetura.
- Acessibilidade e experiência de uso.
- Segurança e desempenho.
- Ideias para atender melhor pequenos negócios e entregadores.
Fluxo sugerido
1. Abra uma Issue descrevendo o problema ou a proposta.
2. Discuta mudanças estruturais antes de implementá-las.
3. Crie uma branch específica para sua contribuição.
4. Escreva ou atualize os testes pertinentes.
5. Execute typecheck, build e testes disponíveis.
6. Abra um Pull Request com contexto, escopo e evidências de validação.
Contribuições devem preservar segurança, isolamento multiempresa e
compatibilidade com os contratos existentes.

Repositório:
https://github.com/enzzodasul/APP-VIAGEM-SEGURA
