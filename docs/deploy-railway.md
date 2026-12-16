# Deploy no Railway com Oracle Autonomous Database (Always Free)

Guia para hospedar o Extrato com **1 vCPU, 0,5 GB de RAM e 0,5 GB de volume**. A decisão está no [ADR-13](adr/ADR-13-deploy-railway-com-autonomous-database.md): o Oracle Free em contêiner não cabe nesses limites, então no Railway rodam só **api** e **web**, e o banco é o **Oracle Autonomous Database Always Free**, gerenciado, fora do Railway.

> **Status:** o código desta mudança tem testes (parser de `DATABASE_URL`, nginx testado no Compose), mas **nenhuma parte foi executada contra um Autonomous nem no Railway**. Os pontos marcados com **[conferir]** dependem do console da Oracle ou do Railway e devem ser verificados no primeiro deploy.

```text
celular ──HTTPS──▶ Railway: web (nginx, porta $PORT) ──rede privada──▶ api (Bun, :3000) ──TLS 1522──▶ Autonomous DB
```

Não há volume: o app não grava em disco (o PDF da fatura é processado em memória e descartado, ADR-06). Os 0,5 GB de volume não são necessários.

## 1. Autonomous Database

1. Crie um **Autonomous Database Always Free** (workload "Transaction Processing" ou "Data Warehouse", tanto faz para o app) na região mais próxima do Railway, para reduzir a latência de cada consulta.
2. **Permita conexões TLS sem wallet.** No console, em *Network*, no campo *Mutual TLS (mTLS) authentication*, clique em *Edit*, desmarque *Require mutual TLS* e salve. O campo deve passar a mostrar "Not Required". Para TLS funcionar é preciso ter uma **ACL** (lista de IPs permitidos) ou um private endpoint.
3. **ACL e o IP do Railway [conferir]:** o IP de saída dos serviços do Railway não é fixo. Opções: (a) liberar a faixa que o Railway informar para saída do seu plano, se houver IP estático; (b) liberar `0.0.0.0/0` na ACL, o que expõe a porta do banco à internet e só é aceitável porque a senha do usuário é forte e o app é pessoal. Prefira (a).
4. Em *Database connection*, copie o **host** e o **service name** do serviço TLS, preferencialmente o `_low` ou `_tp` (menos concorrência, cabe no Always Free). O service name tem a forma `abcd_nomedodb_low.adb.oraclecloud.com`.
5. Crie o usuário da aplicação conectado como `ADMIN` (SQL Worksheet no console). Use uma senha longa e **sem aspas**; o Autonomous exige maiúscula, minúscula e número:

   ```sql
   CREATE USER extrato IDENTIFIED BY "TroqueEstaSenhaLonga123";
   GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE, CREATE VIEW, CREATE PROCEDURE TO extrato;
   ALTER USER extrato QUOTA UNLIMITED ON DATA;
   ```

   As migrações 001 a 007 só criam tabelas e índices (`CREATE TABLE`, `CREATE INDEX`, `CREATE UNIQUE INDEX`); os grants acima cobrem isso com folga. **[conferir]** se o seu Autonomous usa outro tablespace padrão que `DATA`.
6. Monte a `DATABASE_URL` com o esquema **`oracles://`** (TLS). Codifique em URL os caracteres especiais da senha (`@` → `%40`, `:` → `%3A`, `/` → `%2F`):

   ```text
   oracles://extrato:SENHA@adb.sa-saopaulo-1.oraclecloud.com:1522/abcd_nomedodb_low.adb.oraclecloud.com
   ```

   A porta é opcional (padrão 1522). A API monta um descriptor `tcps` com `ssl_server_dn_match=yes`: o certificado do servidor é validado contra o host.
7. **Backup e inatividade [conferir]:** o Autonomous faz backups automáticos, mas a retenção e as regras do Always Free (por exemplo, parada por inatividade) mudam; confira no console. O serviço `backup` do Compose (Data Pump) **não existe** no Railway.

## 2. Railway

Crie um projeto vazio e adicione **dois serviços** a partir do mesmo repositório do GitHub. Nada é lido de arquivo: a configuração é pelo painel e por variáveis.

### Serviço `api`

| Onde | Valor |
|---|---|
| *Settings › Build › Dockerfile Path* | `docker/api.Dockerfile` (contexto: raiz do repositório) |
| *Settings › Deploy › Healthcheck Path* | `/health` |
| *Settings › Networking* | **sem domínio público**; só a rede privada |
| *Settings › Resources* | 1 vCPU / 0,5 GB (o que você contratou) |

O `CMD` da imagem aplica as migrações (`schema_version` evita repetir) e sobe a API. Se uma migração falhar, o deploy falha e o healthcheck derruba a versão nova (veja "Migração que falhou" em [`operacao.md`](operacao.md)).

Variáveis:

| Variável | Valor |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | `3000` (fixa; o nginx aponta para ela) |
| `DATABASE_URL` | a URL `oracles://…` do passo 1.6 |
| `JWT_SECRET` | 32 caracteres ou mais, aleatórios: `openssl rand -base64 48` |
| `APP_URL` | URL pública do **web**, com `https://` (links de convite e de redefinição de senha) |
| `TZ` | `America/Campo_Grande` |
| `LOG_LEVEL` | `info` |
| `HOST` | só se a rede privada for IPv6 apenas (ambientes antigos do Railway): `::` **[conferir]**; ambientes novos aceitam IPv4 e IPv6 |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | opcionais; sem SMTP, a tela do admin mostra o link para copiar |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | opcionais (IA desligada por padrão) |

Segredos só nas variáveis do Railway, nunca no repositório (RNF-09).

### Serviço `web`

| Onde | Valor |
|---|---|
| *Settings › Build › Dockerfile Path* | `docker/web.Dockerfile` (contexto: raiz do repositório) |
| *Settings › Networking* | gere um domínio público (HTTPS) |

Variáveis:

| Variável | Valor |
|---|---|
| `API_UPSTREAM` | `http://${{api.RAILWAY_PRIVATE_DOMAIN}}:3000` |
| `NGINX_PROXY_CONFIAVEL` | veja "IP do cliente" abaixo |

O Railway injeta `PORT`, e o nginx escuta nela (`listen ${PORT}`). O resolver DNS vem do `/etc/resolv.conf` do contêiner. Como o `proxy_pass` usa variável, o nome da API é resolvido a cada requisição e um redeploy da API não exige reiniciar o web.

### IP do cliente e limites por IP

O nginx só confia no `X-Forwarded-For` vindo de `NGINX_PROXY_CONFIAVEL` (padrão `127.0.0.1`). No Railway o tráfego chega ao nginx por um proxy deles, então, **com o padrão, todos os usuários aparecem com o mesmo IP e dividem os limites por IP** (login 10 por 15 min, refresh 300, rotas públicas 30; veja [`operacao.md`](operacao.md)). Para um app pessoal isso é tolerável; para corrigir, confira nos logs do `web` de qual endereço o proxy chega e use esse IP ou sub-rede em `NGINX_PROXY_CONFIAVEL` **[conferir]**. Um valor largo demais deixa clientes forjarem o IP.

## 3. Primeiro acesso

Crie o administrador com a CLI, a partir de uma máquina com a mesma `DATABASE_URL` (a senha vem de `ADMIN_SENHA` e nunca é impressa):

```bash
DATABASE_URL='oracles://extrato:SENHA@host:1522/servico' \
ADMIN_SENHA='uma-senha-longa-123' \
bun run admin:criar -- --email voce@exemplo.com --nome "Seu Nome"
```

Alternativa: `railway ssh` (ou `railway run`) no serviço `api`, com `bun apps/api/src/modules/identity/cli/criar-admin.ts --email … --nome …`. Depois entre pelo domínio do `web`; os demais usuários entram por convite.

## 4. Conferência após o deploy

- [ ] `curl -fsS https://SEU-DOMINIO/health` e `/ready` respondem `200` (`/ready` consulta o banco).
- [ ] Os logs do `api` mostram as migrações aplicadas e "api no ar", sem senha nem `DATABASE_URL`.
- [ ] Login, lançamento de uma receita e de uma despesa, e recarregar a página mantém a sessão (o cookie de refresh é `Secure`; no Railway o HTTPS está ativo).
- [ ] Importar uma fatura em PDF pequena e olhar a memória do `api` no painel (veja abaixo).

## 5. Limites de 0,5 GB de RAM

- **API (Bun):** em repouso deve ficar bem abaixo do limite, mas **não foi medido**. O pico esperado é a importação de PDF (até 10 MB e 50 páginas, no máximo 2 extrações simultâneas, RNF-08): importe uma fatura real e confira o gráfico de memória. Se estourar, reduza para uma extração por vez ou suba o plano.
- **Pool Oracle:** `criarPool` usa no máximo 10 conexões. No Always Free o número de sessões simultâneas é limitado **[conferir]**; com um usuário só, 10 é mais do que o necessário.
- **Web (nginx):** consumo mínimo.
- **Latência:** cada consulta atravessa a internet até o Autonomous; mantenha as regiões próximas e observe o p95 das telas (meta do projeto: resumo do mês < 300 ms, RNF-12, medida com o banco local, não neste desenho).

## 6. Atualizar e voltar atrás

- **Atualizar:** push na branch ligada ao serviço (ou *Redeploy* no painel). As migrações rodam antes de a API subir.
- **Voltar:** no painel, *Deployments › Redeploy* da versão anterior. Migrações só vão para a frente e são compatíveis com a versão anterior da aplicação (regra do projeto); não há `down`. Para desfazer dados, restaure um backup do Autonomous.

## O que não foi testado

- Conexão `oracles://` contra um Autonomous real e a execução das migrações 001 a 007 nele.
- Build e subida das imagens no Railway; a resolução do nome `*.railway.internal` pelo nginx.
- Consumo de memória e CPU com 0,5 GB / 1 vCPU.
- O comportamento do Always Free (limites, inatividade, retenção de backup).
