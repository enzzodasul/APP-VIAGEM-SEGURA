# Como Inicializar o Ambiente Local — Viagem Rastreada

## 1. Subir a Infraestrutura (PostgreSQL, Redis e Keycloak)

````bash
docker compose -f infra/docker-compose.yml up -d
```-------------------------------------------
--------------------------------------------
-----------------------------------------
O Keycloak iniciará na porta `8080` importando automaticamente o realm `viagem-rastreada-dev` (`infra/keycloak/realm-dev.json`).

## 2. Configurar Variáveis de Ambiente do Backend
Copie `backend/.env.example` para `backend/.env`:
```env
OIDC_ISSUER_URL=http://localhost:8080/realms/viagem-rastreada-dev
OIDC_AUDIENCE=account
OIDC_JWKS_URI=http://localhost:8080/realms/viagem-rastreada-dev/protocol/openid-connect/certs
````

## 3. Aplicar Schema e Provisionar Usuário/Organização Dev

```bash
npm run prisma:generate
npx prisma db push --schema=backend/prisma/schema.prisma
npm run seed:dev --workspace=backend
```

## 4. Iniciar Backend e Painel Web

```bash
npm run dev:backend
npm run dev:web
```

## 5. Realizar Login no Painel Web

Acesse `http://localhost:5173/login`, mantenha a aba **E-mail e Senha** selecionada e utilize o usuário de desenvolvimento provisionado pelo realm `viagem-rastreada-dev`:

- **E-mail:** `dev.admin@viagemrastreada.local`
- **Senha:** `DevPassword123!`
