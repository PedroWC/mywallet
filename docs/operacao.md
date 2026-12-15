# Operação do Extrato

Guia de implantação, manutenção e recuperação. O passo a passo para rodar localmente está no [README](../README.md).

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

## Migração que falhou no meio

Se uma migração falhar no meio (o DDL do Oracle faz commit implícito, então ela fica parcialmente aplicada e `schema_version` não registra a versão), a API não sobe e reexecutar a mesma migração falha em "objeto já existe". Corrigir só na próxima migração não basta: a falha trava o executor antes dela. Recupere à mão e reinicie:

- Dropar os objetos que a migração com falha chegou a criar (tabelas, índices, constraints) e corrigir o arquivo `NNN_*.sql` que nunca foi registrado; ou
- se você já completou o estado manualmente, registrar a versão: `INSERT INTO schema_version (versao, descricao) VALUES (NNN, '<descricao>'); COMMIT;`.

## Atualizar

`git pull && docker compose up -d --build` (migrações rodam sozinhas ao subir a API).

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

## Manutenção

```sh
bun run db:expurgar   # remove registros de idempotência com mais de 30 dias
```

O expurgo também roda sozinho uma vez por dia dentro do processo da API. O comando exige o `.env` completo.

## Importar a planilha antiga

Em **Mais > Configurações > Importar planilha** (`/mais/configuracoes/importar`) o usuário envia o `extrato_cartao.xlsx`, confere a prévia (linhas novas, repetidas, ambíguas e problemas) e confirma. As abas mensais são reconhecidas pelo nome (ex.: `Novembro26`) e as colunas pelo cabeçalho. Reimportar o mesmo arquivo não duplica lançamentos. A API não guarda o arquivo: o web o reenvia na prévia e na confirmação, e só um resumo (contagens e o relatório de problemas, sem valores) fica no histórico.

Limites: 5 MB, 5.000 linhas por aba e 20.000 linhas no total; arquivos com conteúdo descompactado grande demais também são recusados (`413 PLANILHA_MUITO_GRANDE`). As migrações rodam sozinhas em `bun run db:migrate` e ao subir a API.

## Variáveis só de teste


`LIMITE_REQUISICOES_TESTE` (inteiro ≥ 1) amplia o limite de 100 requisições por usuário por minuto apenas quando `NODE_ENV=test`; em qualquer outro ambiente é ignorada e a API registra um aviso.

