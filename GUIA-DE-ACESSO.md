============================================================
VIAGEM RASTREADA 1.5.0 — GUIA DE ACESSO LOCAL
============================================================

1. CONTAS DE TESTE — KEYCLOAK

## PERFIL LOGIN SENHA

ADMIN dev.admin@viagemrastreada.local DevPassword123!
ENTREGADOR dev.driver@viagemrastreada.local DevPassword123!
CLIENTE dev.customer@viagemrastreada.local DevPassword123!

2. ENDEREÇOS PARA ACESSAR

## APLICAÇÃO ENDEREÇO

Painel Web http://localhost:5173
Aplicativo Cliente http://localhost:5175
Keycloak http://localhost:8080
Backend API http://localhost:4000

Realm Keycloak:
viagem-rastreada-dev

3. DADOS DO ENTREGADOR

Username: dev-driver
Código de conexão: DEV-DRV-001
Aprovado: true
Disponível inicialmente: false

4. COMO INICIALIZAR O PROJETO

PASTA RAIZ:
C:\app para programação\App-ViagemSegura

PASSO 1 — INICIAR DOCKER

Abra o Docker Desktop e aguarde ficar em execução.

No PowerShell:

cd "C:\app para programação\App-ViagemSegura"

docker compose -f infra/docker-compose.yml up -d

Verificar containers:

docker ps

Serviços:

- PostgreSQL: localhost:5435
- Redis: localhost:6379
- Keycloak: localhost:8080

IMPORTANTE:
Não executar docker compose down -v.

---

PASSO 2 — INICIAR BACKEND

Abra um novo PowerShell:

cd "C:\app para programação\App-ViagemSegura\backend"

npm run dev

Backend:
http://localhost:4000

---

PASSO 3 — INICIAR PAINEL WEB

Abra outro PowerShell:

cd "C:\app para programação\App-ViagemSegura\frontend\apps\web"

npm run dev

Painel:
http://localhost:5173

---

PASSO 4 — INICIAR APLICATIVO DO CLIENTE

Abra outro PowerShell:

cd "C:\app para programação\App-ViagemSegura\frontend\apps\customer"

npm run dev

Aplicativo:
http://localhost:5175

---

PASSO 5 — INICIAR APLICATIVO DO ENTREGADOR

Abra outro PowerShell:

cd "C:\app para programação\App-ViagemSegura\frontend\apps\driver"

npm run dev

Confira no terminal a URL indicada pelo Vite.
A porta pode variar se outra aplicação estiver utilizando a padrão.

# ============================================================ 5. ORDEM PARA TESTAR

1. Iniciar Docker Desktop.
2. Subir PostgreSQL, Redis e Keycloak.
3. Iniciar Backend.
4. Iniciar Painel Web.
5. Iniciar Cliente.
6. Iniciar Entregador.
7. Entrar com as contas independentes.
8. Testar conexão Cliente ↔ Entregador.
9. Testar solicitação e aceite de entrega.

============================================================ 6. GIT — REPOSITÓRIO

GitHub:
https://github.com/enzzodasul/APP-VIAGEM-SEGURA

Branch:
main

Último commit informado:
c80793c

============================================================ 7. OBSERVAÇÕES IMPORTANTES

- Não usar a conta ADMIN para testar operações exclusivas
  do entregador.
- O Cliente e o Entregador possuem identidades separadas.
- O perfil público do entregador começa privado.
- O entregador está inicialmente offline.
- O projeto usa PostgreSQL na porta 5435, não 5432.
- Não compartilhar essas credenciais publicamente.
- Não utilizar essas senhas em produção.

============================================================
FIM DO GUIA DE ACESSO
============================================================

gerar token jwt pelo terminal na raiz vscode:

$senha = Read-Host "Digite a senha do Keycloak" -AsSecureString

> > $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($senha)
> >
> > try {
> > $senhaTexto = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
> >
> >     $body = @{
> >         grant_type = "password"
> >         client_id  = "viagem-rastreada-web"
> >         username   = "dev.admin@viagemrastreada.local"
> >         password  = $senhaTexto
> >     }
> >
> >     $resposta = Invoke-RestMethod `
> >         -Method Post `
> >         -Uri "http://localhost:8080/realms/viagem-rastreada-dev/protocol/openid-connect/token" `
> >         -ContentType "application/x-www-form-urlencoded" `
> >         -Body $body
> >
> >     $resposta.access_token | Set-Clipboard
> >     Write-Host "Token copiado!" -ForegroundColor Green
> >
> > }
> > finally {
> > if ($ptr -ne [IntPtr]::Zero) {
>>         [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
> > }
> > Remove-Variable senhaTexto -ErrorAction SilentlyContinue
> > }
