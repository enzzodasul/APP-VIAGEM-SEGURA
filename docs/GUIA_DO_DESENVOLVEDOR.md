# Guia do Desenvolvedor (Passo a Passo) — Viagem Segura

## 1. Onde fica cada parte do projeto

- **Back-end (API Fastify + Prisma + Socket.IO)**: pasta `backend/`
- **Front-end Web (Painel React + Vite)**: pasta `frontend/apps/web/`
- **Aplicativos Mobile (planejados em Expo/React Native)**:
  - Entregador: `frontend/apps/driver/`
  - Cliente: `frontend/apps/customer/`
- **Pacotes compartilhados**: `frontend/packages/shared-types/` (`@viagem-segura/types`) e `frontend/packages/shared-validation/` (`@viagem-segura/validators`).
- **Infraestrutura local (PostgreSQL/PostGIS + Redis)**: pasta `infra/`.

## 2. Como abrir no VS Code

1. Abra o VS Code.
2. Clique em **File → Open Folder...** e selecione a pasta raiz `App-ViagemSegura`.
3. Na primeira vez, abra o terminal integrado (`Ctrl + '`) na raiz e execute:
   ```bash
   npm install
   npm run prisma:generate
   ```

## 3. Como iniciar PostgreSQL e Redis (Docker)

Certifique-se de que o **Docker Desktop** esteja aberto e rodando, depois execute na raiz:

```bash
docker compose -f infra/docker-compose.yml up -d
```

Portas padrão:
- PostgreSQL (PostGIS): `localhost:5432` (banco `viagem_segura`, usuário `app`)
- Redis: `localhost:6379`

Para aplicar o schema no banco local pela primeira vez:
```bash
npx prisma db push --schema=backend/prisma/schema.prisma
```

## 4. Variáveis de ambiente

- No **back-end**: copie `backend/.env.example` para `backend/.env` e ajuste se necessário (`PORT=4000`, `DATABASE_URL`, `REDIS_URL`, `OIDC_*`).
- No **front-end web**: copie `frontend/apps/web/.env.example` para `frontend/apps/web/.env` (`VITE_API_URL=http://localhost:4000`).

## 5. Como trabalhar nos dois projetos simultaneamente (2 terminais)

No VS Code, abra **dois terminais separados** (clique no ícone `+` no painel de terminal):

**Terminal 1 — Iniciar o Back-end (porta `4000`):**
```bash
cd backend
npm run dev
```

**Terminal 2 — Iniciar o Front-end Web (porta `5173`):**
```bash
cd frontend/apps/web
npm run dev
```

*(Opcional)* Também é possível iniciar a partir da raiz usando `npm run dev:backend` e `npm run dev:web`.

## 6. Como acessar a aplicação

- **Painel Web**: abra o navegador em `http://localhost:5173`
- **Health Check da API**: `http://localhost:4000/health`

O servidor Vite em `5173` já possui proxy configurado para `/health`, `/delivery`, `/tracking` e `/socket.io` apontando para `http://localhost:4000`.

## 7. Como encerrar os servidores

- Em cada terminal (Terminal 1 e Terminal 2), pressione `Ctrl + C`.
- Para parar os containers do PostgreSQL e Redis:
  ```bash
  docker compose -f infra/docker-compose.yml down
  ```

## 8. Como executar os testes e validações

Na pasta raiz `App-ViagemSegura`:

```bash
npm run typecheck
npm run build
npm test
```

Para rodar também o teste de integração com **PostgreSQL real** (em banco isolado na porta `5433`):

```bash
docker compose -f infra/docker-compose.test.yml up -d
$env:TEST_DATABASE_URL="postgresql://app_test:test_only_password@localhost:5433/viagem_segura_test"
npx prisma db push --schema=backend/prisma/schema.prisma
$env:RUN_PG_INTEGRATION="true"; npm test
```
