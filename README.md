# Viagem Segura — Foundation

Base arquitetural inicial para uma plataforma multiempresa de rastreamento de entregas.

## O que está incluído
- Documentação de arquitetura, escopo, segurança, modelo de dados e decisões técnicas.
- API Fastify + TypeScript com health check e estrutura modular inicial.
- Esquema Prisma/PostgreSQL com organizações, membros, entregas e eventos de localização.
- Docker Compose para PostgreSQL com PostGIS e Redis.
- Estrutura inicial para os dois aplicativos móveis e painel administrativo.
- Diretrizes de CI, testes, observabilidade e implantação.

## Importante
Este pacote é uma **fundação de engenharia**, não um produto já pronto para produção. Não inclui credenciais, provedores externos configurados, publicação nas lojas, mapas pagos, autenticação Google/Apple ativada, nem validação em dispositivos reais. Esses passos exigem contas e configuração do proprietário do projeto.

## Arquitetura
- `apps/customer`: aplicativo do cliente (React Native / Expo).
- `apps/driver`: aplicativo do entregador (React Native / Expo).
- `apps/admin`: painel administrativo web.
- `services/api`: API compartilhada (Fastify / TypeScript).
- `infra`: serviços locais e diretrizes operacionais.
- `docs`: decisões, segurança e especificações.

## Pré-requisitos
- Node.js LTS
- npm
- Docker Desktop
- Git
- Android Studio para emulador Android
- macOS + Xcode ou EAS Build para compilar iOS

## Próximos passos
1. Configurar as variáveis de ambiente a partir dos `.env.example`.
2. Criar projeto no provedor de identidade escolhido e configurar Google/Apple.
3. Subir infraestrutura local com `docker compose -f infra/docker-compose.yml up -d`.
4. Instalar dependências em `services/api`, gerar Prisma Client e aplicar migrations.
5. Gerar os projetos Expo com uma versão de SDK oficialmente suportada e conectar as telas aos endpoints.
6. Implementar e testar os fluxos completos antes de qualquer uso comercial.

## Princípios
- O servidor é a fonte de verdade.
- Isolamento de dados por organização.
- Menor privilégio por padrão.
- Nenhum segredo no Git.
- Rastreamento apenas durante uma entrega autorizada.
- Toda funcionalidade sensível precisa de testes de autorização.
