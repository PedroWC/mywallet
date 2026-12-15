# Extrato

PWA de orçamento pessoal em pt-BR: lançamentos, faturas de cartão, metas e relatórios, com dados isolados por usuário.

Monorepo Bun com três pacotes: `apps/api` (Hono + Oracle), `apps/web` (React + Vite, PWA) e `packages/shared` (tipos e regras comuns).

## Pré-requisitos

- Bun 1.4.2
- Docker com Docker Compose v2 (Oracle, testes de integração e subida em servidor)

## Desenvolvimento local

```sh
bun install
cp .env.example .env          # troque as senhas
docker compose up -d oracle   # aguarde ficar "healthy"
bun run db:migrate            # lê DATABASE_URL do ambiente (ex.: export $(grep -v '^#' .env | xargs))
bun run dev                   # api em :3000, web em :5173 (proxy de /api)
```

O Oracle fica exposto apenas em `127.0.0.1:1521`, serviço `FREEPDB1`.

## Primeiro administrador

Depois de `bun run db:migrate`, crie o primeiro ADMIN (a senha vem de `ADMIN_SENHA` ou da primeira linha do stdin e nunca é impressa):

```sh
ADMIN_SENHA='uma-senha-longa-123' bun run admin:criar -- --email voce@exemplo.com --nome "Seu Nome"
# ou: printf '%s\n' 'uma-senha-longa-123' | bun run admin:criar -- --email voce@exemplo.com --nome "Seu Nome"
```

Se já existe um administrador, o comando recusa; use `--forcar` para criar outro. Requer `DATABASE_URL` no ambiente.

Para garantir titular, "Conta própria (Pix/débito)" e as 12 categorias sugeridas em usuários criados antes do onboarding (idempotente):

```sh
bun run onboarding:garantir
```

## Manutenção

```sh
bun run db:expurgar   # remove registros de idempotência com mais de 30 dias
```

O expurgo também roda sozinho uma vez por dia dentro do processo da API. O comando exige o `.env` completo.

## Importar a planilha antiga

Em **Mais > Configurações > Importar planilha** (`/mais/configuracoes/importar`) o usuário envia o `extrato_cartao.xlsx`, confere a prévia (linhas novas, repetidas, ambíguas e problemas) e confirma. As abas mensais são reconhecidas pelo nome (ex.: `Novembro26`) e as colunas pelo cabeçalho. Reimportar o mesmo arquivo não duplica lançamentos. A API não guarda o arquivo: o web o reenvia na prévia e na confirmação, e só um resumo (contagens e o relatório de problemas, sem valores) fica no histórico.

Limites: 5 MB, 5.000 linhas por aba e 20.000 linhas no total; arquivos com conteúdo descompactado grande demais também são recusados (`413 PLANILHA_MUITO_GRANDE`). A Fase 3 não adicionou comandos novos; a migração `005_fixos_parcelas_importacao.sql` roda sozinha em `bun run db:migrate` (e ao subir a API).

## Estado do MVP

Entregue (Fases 0 a 5): acesso e administração (convites, bloqueio, sessões ativas, exclusão de conta); cadastros; lançamentos (duplicar, edição em lote, exportar o mês em CSV); fixos e parcelas; mês com 50/30/20 opcional e comparação com o mês anterior; importação da planilha; faturas em PDF com conferência; a receber (copiar e enviar o resumo); reserva com meta e evolução (S-17); relatório anual com CSV (S-18); meus dados (exportação JSON e exclusão definitiva).

Privacidade: o administrador não vê dados financeiros de outros usuários; o PDF da fatura é processado em memória e descartado; ao excluir a conta, os dados são removidos e a auditoria é anonimizada.

Fora do MVP: TOTP (RF-AUT-07), fallback LLM (bloqueado por Q-07), parsers por emissor C6, PicPay e Mercado Pago (bloqueado por Q-01, há só o parser genérico), modo offline e importação OFX/CSV. Ações pendentes do usuário: ajustes no `.env.example`.

## Testes

```sh
bun run lint
bun run typecheck
bun run test        # unitários
bun run test:int    # integração; usa testcontainers e precisa de Docker
bun run test:e2e    # ponta a ponta (Playwright, Chromium 390x844, axe); precisa de Docker
```

`bun run test:int` sobe um único Oracle Free por execução (cerca de 2 GiB de memória no Docker) e o remove no fim. Para reaproveitar um Oracle já ligado, defina `ORACLE_TEST_URL` (ex.: `oracle://extrato:extrato@localhost:1521/FREEPDB1`); a suíte pode rodar várias vezes seguidas no mesmo banco, mas duas execuções simultâneas contra o mesmo banco não são suportadas (testes que mexem em dados globais, como admins e auditoria, interferem entre si). Argumentos extras vão para o `bun test` (`bun run test:int -- apps/api/test/integracao/ledger`).

`bun run test:e2e` sobe um Oracle de teste (ou usa `ORACLE_TEST_URL`), cria um admin descartável, sobe a API real (`apps/api/src/main.ts`) em `:3100` com `NODE_ENV=test` e o Vite em `:5174`, roda os specs de `apps/web/e2e` e encerra tudo no fim (inclusive com Ctrl+C). Antes da primeira execução, instale o navegador: `bunx playwright install chromium`. Não rode `test:int` e `test:e2e` ao mesmo tempo (dois Oracles não cabem em ~4 GiB de Docker). Em falha, o trace fica em `apps/web/test-results` (`bunx playwright show-trace <arquivo>`).

`LIMITE_LOGIN_TESTE` (inteiro ≥ 1) amplia o limite de 10 logins por IP em 15 min apenas quando `NODE_ENV=test`; em qualquer outro ambiente é ignorada e a API registra um aviso.

`LIMITE_REQUISICOES_TESTE` (inteiro ≥ 1) amplia o limite de 100 requisições por usuário por minuto apenas quando `NODE_ENV=test`; em qualquer outro ambiente é ignorada e a API registra um aviso.

A CI (`.github/workflows/ci.yml`) roda tudo isso (o e2e num job próprio, que guarda `apps/web/test-results` em falha), mais build do web, `verificar-bundle`, gitleaks e Lighthouse CI (performance e acessibilidade >= 0,9).

## Subida do zero em um servidor (RNF-27)

1. Instale Docker e o plugin Compose; clone o repositório.
2. `cp .env.example .env` e preencha: `ORACLE_PASSWORD`, `APP_USER_PASSWORD` (apenas letras e números), `APP_URL` (URL pública), `TZ`, e SMTP/IA/`BACKUP_COPIA_CMD` se for usar. O `.env` nunca é versionado.
3. `docker compose up -d --build`.
   - `oracle` cria o usuário do app na primeira partida (pode levar alguns minutos).
   - `api` espera o Oracle ficar saudável, aplica as migrações e sobe na porta interna 3000.
   - `web` (nginx) serve o PWA e repassa `/api/` e `/health` para a API; fica em `http://servidor:8080`. Coloque um proxy com TLS (Caddy, Traefik, nginx) na frente.
   - `WEB_BIND` (padrão `127.0.0.1`) define em qual interface o `web` publica a porta 8080; o padrão só aceita conexões locais, ou seja, o proxy TLS na mesma máquina. Use `0.0.0.0` só se o proxy estiver em outro host.
   - `NGINX_PROXY_CONFIAVEL` (padrão `127.0.0.1`) é o IP/CIDR do proxy TLS cujo `X-Forwarded-For` o nginx aceita para descobrir o IP real do cliente (limite de taxa e auditoria). Ele precisa ser o IP/sub-rede **de onde o proxy TLS chega ao container**, visto de dentro dele: com port-mapping (`WEB_BIND:8080`), a conexão costuma chegar pelo gateway da bridge do Docker, não por `127.0.0.1` — nesse caso use a sub-rede da bridge (ex.: `172.16.0.0/12`). Se o valor não casar, o nginx ignora o `X-Forwarded-For`, todo mundo aparece com o IP do proxy e **todos os usuários dividem os mesmos limites por IP** (login 10/15 min, refresh 300/15 min, rotas públicas 30/15 min). Confira o IP que chega com `docker compose logs web` depois de um acesso. Um valor largo demais deixa clientes forjarem o IP.
   - O proxy TLS na frente deve emitir `Strict-Transport-Security` (RNF-06); o nginx do `web` não faz TLS.
   - Importação de fatura em PDF: o parser genérico lê linhas `dd/mm descrição valor` e o total da fatura; aceita até 10 MB e 50 páginas, com teto de 2 milhões de caracteres extraídos. O PDF é processado em memória e descartado; a senha, se houver, só é usada na leitura e nunca é gravada. Não há envio a terceiros (LLM desligado).
   - Tempos da importação de fatura (RNF-08): a extração do PDF tem teto de 20 s e no máximo 2 extrações simultâneas (a terceira espera até 10 s, senão 429); cada usuário importa até 6 PDFs por minuto. A conexão HTTP da API fica ociosa no máximo 120 s (`idleTimeout` do Bun) e o nginx espera a resposta por 125 s (`proxy_read_timeout`/`proxy_send_timeout`), um pouco acima da API, para o erro vir dela e não do proxy. Se o proxy TLS na frente tiver timeout próprio, deixe-o ≥ 125 s.
   - `backup` roda `expdp` todo dia às 03:00 (`TZ`).
4. Confira: `curl -fsS http://localhost:8080/health` devolve `{"status":"ok"}`.

Se uma migração falhar no meio (o DDL do Oracle faz commit implícito, então ela fica parcialmente aplicada e `schema_version` não registra a versão), a API não sobe e reexecutar a mesma migração falha em "objeto já existe". Corrigir só na próxima migração não basta: a falha trava o executor antes dela. Recupere à mão e reinicie:

- Dropar os objetos que a migração com falha chegou a criar (tabelas, índices, constraints) e corrigir o arquivo `NNN_*.sql` que nunca foi registrado; ou
- se você já completou o estado manualmente, registrar a versão: `INSERT INTO schema_version (versao, descricao) VALUES (NNN, '<descricao>'); COMMIT;`.

Atualizar: `git pull && docker compose up -d --build` (migrações rodam sozinhas ao subir a API).

## Backup e restauração (RNF-23)

O serviço `backup` exporta o schema do app com Data Pump para o volume `backups`, mantém 30 dias de dumps e, se `BACKUP_COPIA_CMD` estiver definida (ex.: `rclone copy "$1" remoto:extrato`), executa o comando com o caminho do dump para guardar uma cópia fora do servidor.

Como funciona: o `DATA_PUMP_DIR` do PDB fica dentro de `/opt/oracle/admin/FREE/dpdump`, montado no volume `backups` nos serviços `oracle` e `backup`. O script `docker/oracle-init.sh` (montado em `startdb.d`) concede `READ, WRITE` nesse diretório ao usuário do app a cada partida.

Backup manual agora:

```sh
docker compose run --rm backup /backup.sh agora
docker compose run --rm --entrypoint "" backup find /opt/oracle/admin/FREE/dpdump -name 'extrato_*.dmp'
```

Restaurar (o dump precisa estar no volume `backups`; se veio de fora, copie-o para dentro do `DATA_PUMP_DIR` do serviço `oracle`, ex. com `docker compose cp`):

```sh
docker compose exec oracle sh -c 'impdp "$APP_USER/$APP_USER_PASSWORD@localhost:1521/FREEPDB1" \
  schemas="$APP_USER" directory=DATA_PUMP_DIR dumpfile=extrato_AAAAMMDD_HHMMSS.dmp \
  logfile=restauracao.log table_exists_action=replace'
```

Para restaurar em um banco novo, suba só o `oracle` (`docker compose up -d oracle`), rode o `impdp` acima e então `docker compose up -d`. Teste a restauração periodicamente.
