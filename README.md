# Viagem Rastreada (v1.5.0)

**Plataforma SaaS multiempresa de gestão, redes de motoristas e rastreamento de entregas em tempo real.**

> **Nota de Licença:** Este repositório ainda não possui um arquivo `LICENSE` definido pelo proprietário.

O Viagem Rastreada conecta clientes, motoristas independentes e estabelecimentos em uma plataforma própria, sem dependência obrigatória de marketplaces externos.

### Funcionalidades Implementadas (Base Atual)

- **Backend (Fastify + Prisma + PostgreSQL + Socket.IO)**: Autenticação própria (`/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email`) com Argon2id, JWT de curta duração e rotação de refresh tokens (com compatibilidade OIDC opcional), RBAC, ACL, isolamento multiempresa, onboarding seguro (`POST /onboarding/bootstrap-owner`), CRUD e ciclo de vida de entregas, atribuição de motoristas, sessões GPS, streaming em tempo real via Socket.IO e inicialização opcional do Redis (`REDIS_ENABLED`).
- **Painel Web (`frontend/apps/web`)**: React + Vite com Login próprio (e SSO OIDC opcional), Dashboard operacional, Gestão de Entregas com paginação, Detalhes da Entrega e `TrackingPage` com mapa Leaflet e Socket.IO em tempo real.
- **Apps Mobile Web/PWA (`frontend/apps/driver` e `frontend/apps/customer`)**: Estruturas executáveis React + Vite com autenticação própria (e SSO OIDC opcional), navegação em 3 painéis no entregador (`MAPA`, `ENTREGA`, `CHAT`) e acompanhamento de entregas autorizadas no cliente.

### Visão em Evolução (Versão 1.5.0)

- **Módulo `driver-network`**: Redes pessoais (conexão cliente-motorista por usuário exclusivo, QR Code, link/código de convite com consentimento explícito) e redes comerciais (estabelecimentos gerenciando equipes privadas de motoristas).
- **Perfil Profissional Independente do Motorista**: Identidade própria, visibilidade controlada pelo motorista e participação em múltiplas redes comerciais.
- **Solicitações de Serviços**: Fluxo independente entre conexão, disponibilidade e contratação de serviço.
- **Modalidades de Serviço**: Foco inicial exclusivo em **entregas**. Transporte de passageiros não é habilitado automaticamente e depende de avaliação legal, licenças e seguros.

**Status:** Em desenvolvimento.

---

# Estrutura do Projeto

O projeto utiliza uma arquitetura Monorepo, com separação entre Back-end, Front-end, pacotes compartilhados, infraestrutura e documentação.

```text
App-ViagemSegura/
│
├── backend/                              # API Fastify + TypeScript + Prisma
│   ├── prisma/                           # Schema e migrações do banco
│   ├── src/
│   │   ├── config/                       # Configurações e ambiente
│   │   ├── plugins/                      # Plugins do Fastify
│   │   ├── modules/                      # Módulos de negócio
│   │   │   ├── auth/                     # Autenticação e autorização
│   │   │   ├── organizations/             # Empresas e multi-tenancy
│   │   │   ├── users/                    # Usuários e vínculos
│   │   │   ├── deliveries/                # Solicitações e entregas
│   │   │   ├── assignments/               # Atribuição de entregadores
│   │   │   ├── tracking/                  # Rastreamento GPS
│   │   │   ├── events/                    # Eventos e histórico
│   │   │   └── integrations/              # Integrações externas
│   │   └── server.ts                     # Inicialização da API
│   └── tests/                            # Testes automatizados
│
├── frontend/
│   ├── apps/
│   │   ├── web/                          # Painel administrativo React + Vite
│   │   ├── driver/                       # Aplicativo do entregador
│   │   └── customer/                     # Aplicativo do cliente
│   │
│   └── packages/
│       ├── api-client/                   # Cliente HTTP e Socket.IO
│       ├── shared-types/                 # Tipos compartilhados
│       ├── shared-validation/             # Validações Zod
│       └── ui/                            # Design System compartilhado
│
├── infra/                                # Infraestrutura e Docker
│   ├── docker/
│   └── docker-compose.yml
│
├── docs/
│   ├── arquitetura/                      # Documentação arquitetural
│   ├── adr/                              # Decisões arquiteturais
│   ├── GUIA_DO_DESENVOLVEDOR.md          # Guia de instalação
│   ├── ROADMAP.md                        # Planejamento do projeto
│   └── CHANGELOG.md                      # Histórico de alterações
│
├── package.json                          # Workspaces npm
├── package-lock.json
├── tsconfig.base.json
└── README.md
```

> **Observação:** esta árvore representa a organização arquitetural desejada. Alguns diretórios e módulos ainda podem estar em desenvolvimento ou não existir na versão atual do repositório.

---

## Objetivo do Projeto

Construir uma plataforma independente de gestão e rastreamento de entregas, conectando:

- Clientes que precisam solicitar entregas.
- Entregadores que desejam aceitar serviços.
- Empresas que precisam gerenciar suas operações.
- Sistemas externos que futuramente poderão integrar suas solicitações à plataforma.

A intenção é oferecer uma alternativa tecnológica acessível, especialmente para empresários locais que precisam de ferramentas próprias para organizar suas entregas.

## Arquitetura

A arquitetura está sendo desenvolvida como um **Monólito Modular**, com separação de responsabilidades e possibilidade de evolução conforme o crescimento da plataforma.

```text
                  APLICAÇÕES
                      |
       +--------------+--------------+
       |              |              |
    CLIENTE       ENTREGADOR       PAINEL
       |              |              |
       +--------------+--------------+
                      |
                 API FASTIFY
                      |
       +--------------+--------------+
       |              |              |
   PostgreSQL       Redis         Socket.IO
       |              |              |
 Persistência      Cache e       Comunicação
 e histórico     distribuição    em tempo real
```

### Comunicação em tempo real

O projeto utiliza Socket.IO para estruturar a comunicação em tempo real entre backend, painel e aplicações clientes.

O objetivo é permitir que alterações importantes sejam transmitidas automaticamente, sem depender de atualizações manuais ou consultas repetitivas por polling.

Exemplos:

- Novas solicitações de entrega.
- Aceitação de serviços.
- Alterações de status.
- Atualizações de localização GPS.
- Acompanhamento da entrega pelo cliente.

A comunicação em tempo real não substitui o banco de dados. O PostgreSQL continua sendo a fonte principal dos dados persistentes.

### Banco de dados e histórico

- **PostgreSQL:** armazenamento principal dos dados.
- **Prisma:** ORM e acesso tipado ao banco.
- **Redis:** cache e apoio à distribuição de eventos.
- **DeliveryEvent:** histórico das alterações de entregas.
- **AuditLog:** registro de operações relevantes.
- **LocationSample:** armazenamento de amostras de localização GPS.

A evolução da arquitetura deverá considerar índices, paginação, retenção de dados e estratégias para lidar com grandes volumes de localização.

### Escalabilidade

A arquitetura será preparada para evoluir com:

- Processamento assíncrono.
- Filas e workers.
- Distribuição de eventos entre instâncias.
- Escalabilidade horizontal.
- Monitoramento e observabilidade.
- Otimização do armazenamento de dados GPS.

A capacidade de usuários simultâneos dependerá da infraestrutura e deverá ser validada por testes de carga.

## Funcionamento da Plataforma

O fluxo principal será independente de restaurantes e marketplaces.

1. Uma pessoa ou empresa cria uma solicitação de entrega.
2. O backend valida e registra a solicitação.
3. Entregadores elegíveis recebem a oportunidade de aceitar o serviço.
4. Um entregador aceita a solicitação.
5. O sistema registra a atribuição.
6. O entregador realiza a entrega e envia atualizações de localização.
7. O cliente acompanha o percurso em tempo real.
8. A entrega é concluída e seu histórico permanece registrado.

## Integrações Futuras

O núcleo da plataforma não dependerá de sistemas externos para funcionar.

As integrações serão desenvolvidas por módulos independentes, utilizando adaptadores e contratos específicos para cada fornecedor.

Possíveis integrações:

- Goomer.
- iFood.
- Sistemas próprios de pedidos.
- Plataformas de comércio e delivery.
- Outros serviços que disponibilizem APIs e webhooks.

A implementação dependerá dos recursos, das permissões e da documentação oficial de cada plataforma.

## Tecnologias

| Área                 | Tecnologia                    |
| -------------------- | ----------------------------- |
| Backend              | Node.js, Fastify e TypeScript |
| ORM                  | Prisma                        |
| Banco de dados       | PostgreSQL                    |
| Tempo real           | Socket.IO / WebSocket         |
| Cache e distribuição | Redis                         |
| Validação            | Zod                           |
| Frontend Web         | React, Vite e TypeScript      |
| Aplicativos móveis   | Expo e React Native           |
| Infraestrutura       | Docker e Docker Compose       |

## Execução Local

### Requisitos

- Node.js.
- npm.
- Docker e Docker Compose, conforme o ambiente.
- PostgreSQL.
- Redis, quando habilitado na configuração.

### 1. Instalar dependências

Na raiz do projeto:

```bash
npm install
```

### 2. Configurar variáveis de ambiente

Configure os arquivos `.env` utilizando os exemplos disponibilizados no projeto.

Nunca compartilhe ou versione credenciais reais.

### 3. Gerar o Prisma Client

```bash
npm run prisma:generate
```

### 4. Iniciar o Backend

Em um terminal:

```bash
cd backend
npm run dev
```

API: `http://localhost:4000`

### 5. Iniciar o Frontend Web

Em outro terminal:

```bash
cd frontend/apps/web
npm run dev
```

Painel: `http://localhost:5173`

> Consulte o `package.json` e o [Guia do Desenvolvedor](docs/GUIA_DO_DESENVOLVEDOR.md) para confirmar os comandos e requisitos disponíveis na versão atual.

## Comandos da Raiz

```bash
npm install
npm run prisma:generate
npm run typecheck
npm run build
npm test
```

Os scripts devem ser conferidos no `package.json` da raiz.

## Segurança

A plataforma deverá preservar:

- Autenticação e autorização.
- Controle de acesso baseado em funções e permissões (RBAC/ACL).
- Isolamento de dados entre organizações.
- Validação de dados com Zod.
- Proteção de credenciais e tokens.
- Controle de acesso às salas e eventos Socket.IO.
- Validação de propriedade das entregas.
- Registro de eventos importantes.
- Testes automatizados para fluxos críticos.

## Roadmap

- [x] Fundação inicial do monorepo.
- [x] Estrutura inicial do backend.
- [x] Autenticação e autorização.
- [x] Modelagem inicial de organizações e entregas.
- [x] Fundação inicial do rastreamento GPS.
- [x] Gateway inicial Socket.IO.
- [ ] Consolidar comunicação em tempo real nas aplicações.
- [ ] Evoluir o rastreamento GPS.
- [ ] Desenvolver os aplicativos móveis.
- [ ] Consolidar histórico e auditoria.
- [ ] Implementar processamento assíncrono.
- [ ] Desenvolver integrações externas.
- [ ] Executar testes de carga.
- [ ] Definir e publicar a licença open source.

> Os itens concluídos representam a fundação registrada no histórico de desenvolvimento e devem ser conferidos com o código atual.

## Como Contribuir

O Viagem Rastreada é uma iniciativa open source em desenvolvimento e está aberto à colaboração da comunidade.

Contribuições são bem-vindas de:

- Desenvolvedores Backend.
- Desenvolvedores Frontend.
- Desenvolvedores Mobile.
- Estudantes de programação.
- Profissionais de arquitetura de software.
- Pessoas interessadas em logística e tecnologia.

Para contribuir:

1. Faça um Fork do repositório.
2. Crie uma branch para sua alteração.
3. Implemente e documente suas mudanças.
4. Execute os testes disponíveis.
5. Abra um Pull Request explicando sua contribuição.

## Repositório

[github.com/enzzodasul/APP-VIAGEM-SEGURA](https://github.com/enzzodasul/APP-VIAGEM-SEGURA)

## Licença

A licença do projeto ainda precisa ser definida e adicionada ao repositório.

Até que exista um arquivo `LICENSE`, não presuma que o código está liberado para uso, redistribuição ou modificação sob uma licença open source específica.
