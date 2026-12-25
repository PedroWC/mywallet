# Operação do Extrato

Guia de implantação, manutenção e recuperação. O passo a passo para rodar localmente está no [README](../README.md).

## Subida do zero em um servidor (RNF-27)

1. Instale Docker e o plugin Compose; clone o repositório.
2. `cp .env.example .env` e preencha: `POSTGRES_PASSWORD`, `APP_USER`, `APP_USER_PASSWORD` (senhas apenas com letras e números), `APP_URL` (URL pública), `TZ`, e SMTP/IA/`BACKUP_COPIA_CMD` se for usar. O `.env` nunca é versionado.
3. `docker compose up -d --build`.
   - `postgres` cria o banco na primeira partida (segundos), com a collation ICU `pt-BR`, e o usuário do app (`docker/postgres-init.sh`), que é dono só desse banco. O superusuário `postgres` fica para administração.
   - `api` espera o banco ficar saudável, aplica as migrações e sobe na porta interna 3000.
   - `web` (nginx) serve o PWA e repassa `/api/` e `/health` para a API; fica em `http://servidor:8080`. Coloque um proxy com TLS (Caddy, Traefik, nginx) na frente.
   - `WEB_BIND` (padrão `127.0.0.1`) define em qual interface o `web` publica a porta 8080; o padrão só aceita conexões locais, ou seja, o proxy TLS na mesma máquina. Use `0.0.0.0` só se o proxy estiver em outro host.
   - `NGINX_PROXY_CONFIAVEL` (padrão `127.0.0.1`) é o IP/CIDR do proxy TLS cujo `X-Forwarded-For` o nginx aceita para descobrir o IP real do cliente (limite de taxa e auditoria). Ele precisa ser o IP/sub-rede **de onde o proxy TLS chega ao container**, visto de dentro dele: com port-mapping (`WEB_BIND:8080`), a conexão costuma chegar pelo gateway da bridge do Docker, não por `127.0.0.1` — nesse caso use a sub-rede da bridge (ex.: `172.16.0.0/12`). Se o valor não casar, o nginx ignora o `X-Forwarded-For`, todo mundo aparece com o IP do proxy e **todos os usuários dividem os mesmos limites por IP** (login 10/15 min, refresh 300/15 min, rotas públicas 30/15 min). Confira o IP que chega com `docker compose logs web` depois de um acesso. Um valor largo demais deixa clientes forjarem o IP.
   - O proxy TLS na frente deve emitir `Strict-Transport-Security` (RNF-06); o nginx do `web` não faz TLS.
   - Importação de fatura em PDF: o parser genérico lê linhas `dd/mm descrição valor` e o total da fatura; aceita até 10 MB e 50 páginas, com teto de 2 milhões de caracteres extraídos. O PDF é processado em memória e descartado; a senha, se houver, só é usada na leitura e nunca é gravada. Não há envio a terceiros (LLM desligado).
   - Tempos da importação de fatura (RNF-08): a extração do PDF roda num processo à parte, com teto de 10 s e 512 MB, e no máximo 2 extrações simultâneas (a terceira espera até 10 s, senão 429); cada usuário importa até 6 PDFs por minuto, um por vez. A conexão HTTP da API fica ociosa no máximo 120 s (`idleTimeout` do Bun) e o nginx espera a resposta por 125 s (`proxy_read_timeout`/`proxy_send_timeout`), um pouco acima da API, para o erro vir dela e não do proxy. Se o proxy TLS na frente tiver timeout próprio, deixe-o ≥ 125 s.
   - `backup` roda `pg_dump` todo dia às 03:00 (`TZ`).
4. Confira: `curl -fsS http://localhost:8080/health` devolve `{"status":"ok"}`.

## Atualizar

`git pull && docker compose up -d --build` (migrações rodam sozinhas ao subir a API).

## Deploy automático

Quando a CI da `main` fica verde, o workflow `.github/workflows/deploy.yml` envia o código ao servidor por SSH e sobe a stack. Também dá para rodar a mão em Actions > Deploy > Run workflow.

- A chave de deploy só executa `/usr/local/bin/extrato-deploy` (cópia de `docker/deploy/extrato-deploy.sh`, instalada pelo root; mudou o script? reinstale a mão). O script troca os arquivos de `/opt/extrato`, preservando o `.env` e os marcadores de versão, faz um backup, reconstrói e sobe com `--wait`.
- Há uns 5 a 15 segundos de indisponibilidade na troca da API e do web.
- **Volta automática (M-05).** O workflow passa o SHA do commit como comando SSH (`$SSH_ORIGINAL_COMMAND`); o script só aceita 40 caracteres hexadecimais minúsculos (sem SHA, usa `manual-AAAAMMDDHHMMSS` e avisa). As imagens levam esse SHA como etiqueta (`extrato-api:<sha>`, `extrato-web:<sha>`). Em `/opt/extrato` ficam `.versao-atual` (a etiqueta no ar) e `.versao-anterior`. Se `up --wait` ou o `/health` falharem, o script sobe de novo a etiqueta anterior, confere a saúde e **sai com código diferente de 0** (o workflow fica vermelho). Sem `.versao-atual` não há para onde voltar e o script diz isso.
- **Primeiro deploy com este script (uma vez só):** o que está no ar foi construído sem etiqueta. Antes do merge, confira com `docker images | grep extrato` (deve haver `extrato-api` e `extrato-web` com a etiqueta `latest`) e grave `echo latest > /opt/extrato/.versao-atual`. Sem isso, uma falha nesse primeiro deploy não tem volta automática.
- **A volta é só de código.** Migrações rodam na partida da API e **não têm `down`**. Por isso toda migração precisa ser compatível com a versão anterior do código: adicionar coluna nullable, tabela ou índice é seguro; remover ou renomear coluna e criar `NOT NULL` sem padrão exigem dois deploys (primeiro o código que para de usar, depois a migração que remove). O migrador ignora versões já aplicadas que a imagem não conhece (CA-05).
- O resumo final do deploy mostra `AVISO: backup com pendência (...)` quando a cópia externa ou a restauração testada está atrasada (ver "Backup e restauração"); o deploy não falha por isso.
- **Reinstale o script no servidor** sempre que `docker/deploy/extrato-deploy.sh` mudar (ele é uma cópia instalada pelo root, de propósito: a chave de deploy não executa o que chega no pacote).
- **Imagens prontas (M-05, D-5).** O job `imagens` da CI constrói `extrato-api` e `extrato-web` e, só em push na `main` com a CI verde, publica no GHCR com a etiqueta do SHA (`VERSAO_APP` vira a `versao_app` dos relatos de falha). O deploy inclui no pacote o arquivo `.imagens` (ex.: `ghcr.io/dono/`) e o servidor faz `docker compose pull api web`, sem build. Se não houver `.imagens`, se o pull falhar ou com `EXTRATO_MODO=build` no ambiente, constrói localmente e avisa. Depois de cada deploy bem-sucedido o servidor mantém só as 3 últimas etiquetas de cada imagem, sempre incluindo a atual e a anterior.
- **Passo único depois da primeira publicação:** em GitHub > Packages, torne `extrato-api` e `extrato-web` públicos (o servidor faz `pull` sem credencial). Enquanto estiverem privados, o `pull` falha e o deploy cai no build local.
- Testes do script: `bash docker/deploy/teste-deploy.sh` (roda na CI, job `scripts`).
- Segredos do repositório: `DEPLOY_HOST`, `DEPLOY_SSH_KEY` e `DEPLOY_KNOWN_HOSTS`.

## Token de API para um agente externo (RF-AUT-09, ADR-15)

Um agente externo (por exemplo, o Claude no terminal) lança gastos com um token, sem a sua senha.

- **Criar:** em Ajustes > Acesso para agentes, informe um nome e a validade e escolha as permissões. O token (`ext_...`) aparece **uma única vez**: copie e guarde num arquivo seu, com permissão `600`, fora do repositório.
- **Usar:** `Authorization: Bearer ext_...` em `GET /api/v1/agente/cadastros` (meios, responsáveis e categorias ativos, e os padrões) e `POST /api/v1/agente/lancamentos` (mesmo corpo de `POST /lancamentos`; envie sempre `Idempotency-Key`). Em produção: `https://mywallet.carvalhaes.dev/api/v1/agente/...`.
- **Abastecimento:** `GET /agente/cadastros` também lista `veiculos` ativos e marca as categorias de combustível (`combustivel: true`). Para registrar um abastecimento, envie em `POST /agente/lancamentos` o bloco `abastecimento` (`veiculoId`, `odometroKm`, `precoLitro` em milésimos de real, ex.: 5,899 → 5899; `litros` em mililitros é opcional). Valem as mesmas regras do app (RN-VEI-02..04), inclusive `422 ODOMETRO_INCOERENTE`. Lançamento antigo sem abastecimento se completa no app, editando o lançamento (Q-7).
- **Revogar:** na mesma tela, "Revogar". Vale na hora.
- **Revisar o que o agente criou:** `GET /lancamentos?origem=AGENTE`.
- **Emergência (suspeita de vazamento, sem acesso ao app):** `docker compose exec postgres psql -U postgres -d extrato -c "UPDATE token_api SET revogado_em = now() WHERE revogado_em IS NULL"`. Revoga todos os tokens de todos os usuários.
- Limites: 20 requisições por minuto e 300 por dia por token (contados no banco, sobrevivem ao deploy).
- Mensagens de log `token de API recusado` trazem só o motivo (`desconhecido`, `expirado`, `revogado`, `usuario_inativo`, `formato`), nunca o token.

## CI em pull request só de documentação

O job `mudancas` de `.github/workflows/ci.yml` compara o PR com a base. Se todos os arquivos alterados forem `.md` em `docs/`, `.md` na raiz ou `.claude/**`, os jobs `verificar`, `cobertura`, `scripts`, `imagens` e `e2e` são pulados. Job pulado por `if:` conta como sucesso na proteção de branch, então os checks podem ser obrigatórios sem travar um PR de documentação.

- O job `segredos` (gitleaks) roda sempre, porque segredo pode vir num `.md`.
- Todo `push` roda a CI inteira: a `main` precisa publicar a imagem do SHA (M-05).
- `docs/api/openapi.json`, qualquer imagem em `docs/` e qualquer outro arquivo contam como código e disparam tudo.
- Não use `paths-ignore` no gatilho: o workflow não rodaria e o check obrigatório ficaria pendente para sempre.

## Proteção da branch main (Q1, T2-O1)

A CI só barra o merge se o GitHub exigir os checks. Isto é configuração do repositório, feita uma vez por quem é administrador (não vai no código):

```bash
gh api -X PUT repos/PedroWC/mywallet/branches/main/protection --input - <<'JSON'
{
  "required_status_checks": {
    "strict": true,
    "contexts": ["verificar", "cobertura", "scripts", "e2e", "segredos"]
  },
  "enforce_admins": false,
  "required_pull_request_reviews": null,
  "restrictions": null
}
JSON
```

Confira os nomes em Settings > Branches depois do primeiro push (cada job da `ci.yml` vira um check). `gh api repos/PedroWC/mywallet/branches/main/protection` mostra o estado atual.

## Backup e restauração (RNF-23)

O serviço `backup` grava um `pg_dump` em formato custom no volume `backups`, mantém 30 dias de dumps e, se `BACKUP_COPIA_CMD` estiver definida (ex.: `rclone copy "$1" remoto:extrato`), executa o comando com o caminho do dump para guardar uma cópia fora do servidor. O dump é escrito como `.parcial` e renomeado só quando termina.

**Cópia fora do servidor é exigida** (`BACKUP_EXIGE_COPIA`, padrão `true`; use `false` só em desenvolvimento local). Sem `BACKUP_COPIA_CMD`, ou se o comando falhar, o `backup.sh agora` sai com **código 3** (o dump local existe; código 1 é falha do `pg_dump`) e o serviço fica `unhealthy` em `docker compose ps`. O deploy **não é bloqueado**: o backup antes do deploy tolera o código 3 e o resumo final imprime `AVISO: backup com pendência (...)`.

**Decisão em produção (2026-12-18): cópia externa desligada.** Em produção, `BACKUP_EXIGE_COPIA=false` e `BACKUP_COPIA_CMD` não está definida, por escolha do dono. O dump diário e a restauração semanal testada seguem valendo, mas o dump fica no mesmo servidor e no mesmo disco do banco: perder o disco ou a máquina perde o banco e os backups juntos. É um risco aceito, não uma pendência esquecida. Antes de mudança grande, baixe um dump para outra máquina (`docker compose run --rm -T backup /backup.sh agora`, depois `docker compose cp` do arquivo mais recente de `/backups` e `scp`). Para voltar a exigir a cópia, defina `BACKUP_COPIA_CMD` e remova `BACKUP_EXIGE_COPIA=false`.

**Cópia para outro servidor por SSH** (T2-O6, E4): `docker/backup/copia-rsync.sh` envia cada dump por `rsync` e só fala com servidor já conhecido. Passo a passo:

1. No servidor de destino, crie um usuário só para isso e um diretório (ex.: `/backups/extrato`).
2. No servidor do Extrato, gere a chave no volume `backup_ssh` (o deploy não mexe nele) e registre o destino:

```sh
docker compose run --rm backup sh -c 'apk add --no-cache openssh-client-default openssh-keygen &&
  ssh-keygen -t ed25519 -N "" -f /ssh/id_ed25519 &&
  ssh-keyscan -p 22 DESTINO > /ssh/known_hosts && ssh-keygen -lf /ssh/known_hosts && cat /ssh/id_ed25519.pub'
```

3. Compare a impressão digital mostrada com a do destino (`ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` lá).
4. Em `~/.ssh/authorized_keys` do destino, restrinja a chave a gravar naquele diretório: `restrict,command="rrsync -wo /backups/extrato" ssh-ed25519 AAAA...`. Com `rrsync`, o caminho em `COPIA_DESTINO` é relativo a ele (`usuario@destino:/`).
5. No `.env`: `BACKUP_COPIA_CMD='/copia-rsync.sh "$1"'`, `COPIA_DESTINO=usuario@destino:/`, `COPIA_PORTA=22`, e remova `BACKUP_EXIGE_COPIA=false`.
6. Suba e teste: `docker compose up -d backup && docker compose run --rm backup /backup.sh agora` (código 0) e confira o arquivo no destino.

O dump tem todos os dados financeiros e chega ao destino sem cifra própria: o destino precisa de disco cifrado ou acesso tão restrito quanto o do servidor. A cópia não apaga nada lá; a retenção do destino é por conta dele. O painel do admin alerta quando a última cópia tem mais de 36 h ou nunca aconteceu: a API lê só o marcador, no volume `backup_estado`, e nunca enxerga os dumps. Com a cópia desligada por decisão (acima) o alerta também fica aceso, de propósito: ele só apaga com uma cópia externa recente. A API não exige a cópia para abrir o cadastro; é um passo da lista "Antes de abrir".

**Marcadores em `/backups`** (segundos desde a época), lidos pelo `healthcheck` (`docker/backup/saude.sh`, a cada 5 min):

| Marcador | Escrito por | Saudável quando |
|---|---|---|
| `ultimo_ok_externo` | `backup.sh`, só depois da cópia externa bem-sucedida | tem até 36 h (se a cópia é exigida) |
| `ultimo_restore_ok` | `restaurar-teste.sh`, só se a sanidade passou | tem até 8 dias |
| `primeiro_dump` | `backup.sh`, uma vez | carência de 8 dias até a primeira restauração testada |

**Restauração testada toda semana.** Aos domingos, depois do backup, o laço roda `restaurar-teste.sh`: sobe um PostgreSQL temporário **só por socket**, em diretório e porta próprios (nunca toca no banco real), restaura o dump mais recente, confere `schema_version` (sem lacunas e sem versão que o código não conhece), as tabelas `usuario`, `lancamento`, `fatura` e `refresh_token` e a leitura de contagens, e apaga tudo. O log traz só contagens, nunca dado. À mão: `docker compose run --rm backup /restaurar-teste.sh`. Os testes (`docker/backup/teste-backup.sh` e `teste-restauracao.sh`, este com Docker) rodam na CI, job `scripts`.

Backup manual agora:

```sh
docker compose run --rm backup /backup.sh agora
docker compose run --rm --entrypoint "" backup sh -c 'ls -l /backups'
```

Restaurar (o dump precisa estar no volume `backups`; se veio de fora, copie-o com `docker compose cp arquivo.dump backup:/backups/`). Pare a API antes, para nada gravar durante a restauração:

```sh
docker compose stop api web
docker compose exec backup pg_restore --clean --if-exists --single-transaction \
  --dbname=extrato /backups/extrato_AAAAMMDD_HHMMSS.dump
docker compose up -d
```

`--single-transaction` desfaz tudo se algo falhar. Em um servidor novo, suba o banco e o backup (`docker compose up -d backup`), restaure e só então `docker compose up -d`. Teste a restauração periodicamente, num banco separado:

```sh
docker compose exec postgres createdb -U postgres -O extrato restauracao
docker compose exec backup pg_restore --dbname=restauracao --exit-on-error /backups/ARQUIVO.dump
docker compose exec postgres dropdb -U postgres restauracao
```

## Manutenção

```sh
bun run db:expurgar   # aplica a retenção abaixo e imprime quantas linhas saíram de cada tabela
```

O expurgo também roda sozinho uma vez por dia dentro do processo da API. O comando exige o `.env` completo.

### Retenção de dados

| Tabela | Remove quando | Nunca remove |
|---|---|---|
| `idempotencia` | `criado_em` há mais de 30 dias | |
| `refresh_token` | `expira_em` há mais de 7 dias (o refresh vive 30 dias, então a linha dura cerca de 37) | sessão ativa |
| `reset_senha_token` | `expira_em` há mais de 7 dias | |
| `convite` | nunca aceito (`usado_em` nulo) e `expira_em` há mais de 30 dias | convite aceito (histórico de quem entrou) |
| `auditoria` | só `AUTH_LOGIN_FALHA`, com mais de 90 dias | as demais ações (conta e segurança) |
| `erro_cliente` | `criado_em` há mais de 30 dias | |
| `envio_email` | `criado_em` há mais de 90 dias | Registro de envio de e-mail, sem endereço nem conteúdo |
| `cadastro_pendente` | `expira_em` há mais de 7 dias | |
| `lista_de_espera` | liberada há mais de 30 dias, ou sem liberação e com mais de 180 dias | quem ainda espera dentro do prazo |
| `evento_gateway`, `tarefa_gateway` | concluídos há mais de 90 dias | o que ainda não foi concluído |
| `aviso_cobranca` | há mais de 1 ano | |
| `lancamento_excluido` | `excluido_em` há mais de 1 dia (cópia para "Desfazer", com valores do usuário; dura no máximo cerca de 2 dias) | |
| `lembrete_enviado` | `criado_em` há mais de 90 dias | |
| `cobranca`, `assinatura_gateway` | nunca | registro contábil |
| `limite_de_taxa` | janela vencida há mais de 7 dias | janela em curso |

Cada limpeza apaga em lotes de 1.000 e roda em sequência; se uma tabela falhar, a API registra um aviso com o nome da tabela e segue com as outras (o comando sai com código 1). **Pendência:** as demais ações de auditoria ainda não expiram; definir o prazo (LGPD, mínimo necessário).

### Falhas do navegador (M-14)

O navegador relata exceções não tratadas, promessas rejeitadas, falhas de renderização e respostas 5xx da API para `POST /api/v1/erros-cliente` (rota pública, até 8 KB e 30 relatos por IP a cada 15 min). A tabela `erro_cliente` não guarda usuário nem IP. Para triar:

```bash
bun run erros:resumo                       # os 20 grupos mais frequentes (mensagem + rota + origem)
bun run erros:resumo --limite 50
bun run erros:resumo --ate 2026-12-31 --limpar   # apaga o que já foi triado, até o fim desse dia
```

Relato malformado é descartado com 204 e um aviso no log (sem o conteúdo). O erro de `origem = api` traz o `request_id`, que liga ao log do servidor.

### Consultas lentas (O-03)

Toda consulta SQL acima de `CONSULTA_LENTA_MS` (padrão 500; `0` desliga) gera um `warn` `consulta lenta` com `caso_de_uso`, `duracao_ms`, `consulta` (só os 80 primeiros caracteres do SQL) e `request_id`/`usuario_id` quando houver requisição. Nunca vão os parâmetros nem as linhas. Fora de caso de uso (ex.: o middleware de acesso) o nome é `fora-de-caso-de-uso`. Medido: ~0,14 ms por consulta com e sem o medidor (5.000 `SELECT` seguidos), sem diferença fora do ruído.

```bash
docker compose logs api | grep '"consulta lenta"'
```

### Registro de caso de uso (O-02)

Cada caso de uso executado grava uma linha `info` `caso_de_uso` com `caso_de_uso` (nome da classe), `usuario_id`, `resultado` (`ok`, o `code` do erro de negócio ou `excecao`) e `duracao_ms`, junto do mesmo `request_id` da linha `requisicao`. Nunca entra valor, descrição, nome ou conteúdo de PDF. Fora de requisição (CLI, teste) nada é registrado.

## E-mail e planos (T2-O4)

- **SMTP:** convite, redefinição de senha e lembretes de vencimento dependem dele. Sem as variáveis `SMTP_*` a API sobe com um aviso no log e o painel do admin mostra o alerta "e-mail não configurado"; o link continua disponível para o admin copiar. Cada envio tenta 3 vezes e deixa um registro em `envio_email` (sem endereço nem conteúdo). Falhas das últimas 24 h aparecem no painel; o registro é apagado após 90 dias.
- **Lembretes de vencimento (RN-LEM):** uma rotina de hora em hora dentro da API (a primeira 3 minutos depois de subir) avisa o que vence em até 3 dias, das 8h às 20h no fuso de cada pessoa. Só para quem ligou em Preferências; não há variável nova. Sem SMTP nada é enviado nem marcado como avisado, e a opção aparece desativada. Cada aviso grava `lembrete_enviado` **antes** do envio: se o servidor de e-mail recusar as 3 tentativas, o log mostra `falha no lembrete da conta` (só id e tipo do erro), a falha aparece no painel e o aviso não se repete. Falha da rotina inteira aparece como `falha na rotina agendada` com `rotina: lembretes`; a mesma mensagem vale para as rotinas da cobrança (antes, `falha na rotina de cobrança`). Para desligar para todos em emergência, sem perder a escolha de ninguém, remova o SMTP (também para convites e redefinições) ou volte a versão.
- **Planos:** contas existentes entram no plano `FUNDADOR` (sem limite). O admin ajusta planos em `PUT /admin/planos/:id` e a assinatura de um usuário em `PUT /admin/usuarios/:id/assinatura`, sempre com motivo; as ações ficam na auditoria. Para folgar um usuário sem mudar de plano, use `limitesExtra`.

## Cadastro público (T2-O6, D-12)

O cadastro nasce **fechado** e só muda em Admin → Cadastro. A API recusa abrir enquanto faltar alguma condição, e a tela diz qual.

| Variável | Para quê | Padrão |
|---|---|---|
| `HCAPTCHA_SITE_KEY`, `HCAPTCHA_SECRET` | Chaves do hCaptcha (as duas ou nenhuma) | vazio: cadastro não abre |
| `TERMOS_CONTROLADOR`, `TERMOS_CONTATO` | Quem oferece o serviço e o contato, nos textos legais | vazio: não há termo vigente |
| `LIMITE_CADASTRO_IP_HORA` | Pedidos por IP por hora | 5 |
| `LIMITE_CADASTRO_DOMINIO_HORA` | Pedidos por domínio de e-mail por hora | 3 |
| `LIMITE_CADASTRO_PROVEDOR_HORA` | O mesmo, para provedores públicos (gmail.com, outlook.com…) | 60 |
| `LIMITE_CADASTRO_EMAIL_DIA` | Pedidos por e-mail por dia | 3 |
| `LIMITE_CONFIRMACAO_IP_HORA` | Confirmações por IP por hora | 10 |

**Ao preencher `TERMOS_*`, todas as contas existentes passam a ver a tela de aceite** no próximo acesso. O mesmo acontece quando a linha `Versão:` de um arquivo de `docs/legal` muda.

**Antes de abrir**, nesta ordem:

1. Revisão jurídica de `docs/legal` e as variáveis acima no `.env`; SMTP funcionando (Admin sem alerta de e-mail).
2. Cópia externa do backup ligada (acima) e painel sem o alerta.
3. Plano padrão com limites (Admin → Planos). Convites novos também passam a receber esse plano.
4. `bun run carga` sem falha, numa máquina parecida com o servidor: sobe banco e API descartáveis e mede cada leitura pesada (p95 até 300 ms com 20 mil lançamentos e as faturas de 3 meios de pagamento, RNF-12; `CARGA_LANCAMENTOS=50000` mostra a folga) e 50 logins simultâneos.
5. Triagem de `bun run erros:resumo` e do log de consulta lenta em produção.
6. Beta fechado: modo **Lista de espera** com teto baixo, liberando poucos convites por vez. Só depois, **Aberto** com teto.

**Risco aceito:** com 3 pedidos e CAPTCHA resolvido alguém bloqueia por uma hora os cadastros de um domínio comum (60 num provedor público). Se acontecer, suba `LIMITE_CADASTRO_DOMINIO_HORA`.

**Token dos links no log:** o log de acesso do nginx e o relato de erros trocam o token por `:token`. O log de **erro** do nginx ainda mostra o caminho completo quando a API está fora do ar: trate-o como sensível.

Para fechar numa emergência: Admin → Cadastro → Fechado. Vale na requisição seguinte.

## Cobrança (T2-O7, D-13, ADR-20)

A venda nasce **desligada**. Ela só liga em Admin → Cobrança, e a tela diz o que falta.

| Variável | Para quê | Padrão |
|---|---|---|
| `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` | Chaves do Mercado Pago (as duas ou nenhuma; com uma só, a API não sobe) | vazio: não vende |
| `FORNECEDOR_NOME`, `FORNECEDOR_DOCUMENTO`, `FORNECEDOR_ENDERECO` | Quem vende, mostrado em `/planos` (Decreto 7.962/2013). O contato é `TERMOS_CONTATO` | vazio: não vende |

Endereço dos avisos, a cadastrar na aplicação do Mercado Pago: `https://<domínio>/api/v1/webhooks/mercado-pago`, com os eventos de pagamento e de assinatura.

**Antes de ligar a venda**, nesta ordem:

1. **Prova com contas de teste** (uma vendedora e uma compradora), que ainda **não foi feita**: assinar no cartão, pagar um Pix, receber o aviso de cada um, cancelar e devolver. Confirma dois pontos que a documentação não prova: se o aviso de assinatura chega (V1) e se a conferência da assinatura do webhook bate com um aviso real (V8). Aviso recusado aparece no log do nginx como 401. Confira também quanto tempo o Mercado Pago leva para a primeira cobrança de uma assinatura nova: quem autoriza o cartão no fim da carência tem 2 dias (`DIAS_PARA_A_PRIMEIRA_COBRANCA`).
2. Revisão jurídica de `docs/legal` e conversa com o contador (nota fiscal e guarda das cobranças de contas excluídas).
3. Plano padrão com limites, preço do plano pago e, se quiser, o plano do teste (Admin → Planos e Admin → Cobrança).
4. Todas as instâncias na mesma versão: a versão anterior apagaria o prazo de uma conta paga ao editá-la.

**Desligar a venda** esconde preço e contratação de todos, menos de quem já paga: o cartão segue renovando e o Pix do próprio plano continua podendo ser pago.

**Se algo falhar:**

- O painel mostra "pagamento falhando" quando um aviso ou pedido ao Mercado Pago está há mais de 1 h sem conclusão, ou quando, nos últimos 7 dias, um aviso terminou com erro ou uma cobrança ficou com divergência. A fila tenta de novo sozinha (1, 2, 4… minutos, até 6 h), e uma conferência diária busca o que o aviso perdeu.
- O webhook responde 200 a todo aviso com assinatura válida, mesmo com o Mercado Pago fora do ar, porque a fila assume dali. Responde 401 (`ASSINATURA_INVALIDA`) quando a assinatura ou os ids não conferem; muitos 401 seguidos indicam `MP_WEBHOOK_SECRET` errado.
- Cobrança com divergência aparece em Admin → Cobrança com o motivo. Valor diferente não libera acesso: confira no Mercado Pago e devolva por lá, ou registre o pagamento em Usuários.
- Estorno feito no painel do Mercado Pago retira o mês e encerra a assinatura do cartão.
- Pagamento manual não é devolvido pelo app: devolva por fora.
- Bloquear a conta encerra o cartão, mas um Pix aberto antes disso ainda pode ser pago por até 24 h; se for, devolva pelo Mercado Pago.

**Para voltar a versão**, desligue a venda e não edite assinaturas enquanto a versão antiga estiver no ar. Depois da primeira cobrança real, exporte a tabela `cobranca` antes de desfazer a migração 013.

## Papéis administrativos (T2-O8, D-14, ADR-21)

- Dê o papel em Admin → Usuários → Alterar papel, ou já no convite. Vale no pedido seguinte da pessoa, sem novo login. Só o `ADMIN` muda papéis, e o último `ADMIN` ativo não pode mudar.
- `SUPORTE` só redefine senha com SMTP configurado: o link vai direto ao e-mail da pessoa.
- A auditoria mostra, em cada ação administrativa, o papel de quem agiu.

**Para voltar a versão**, rebaixe antes os papéis novos: a versão anterior não os conhece. Enquanto a API antiga estiver no ar, a migração 017 pode ficar. Para desfazê-la também, use o roteiro do cabeçalho de `db/migrations/017_papeis.sql`, que começa por:

```sql
UPDATE usuario SET papel = 'USER' WHERE papel IN ('SUPORTE', 'FINANCEIRO');
UPDATE convite SET papel = 'USER' WHERE papel IN ('SUPORTE', 'FINANCEIRO');
```

## Importar a planilha antiga

Em **Mais > Configurações > Importar planilha** (`/mais/configuracoes/importar`) o usuário envia o `extrato_cartao.xlsx`, confere a prévia (linhas novas, repetidas, ambíguas e problemas) e confirma. As abas mensais são reconhecidas pelo nome (ex.: `Novembro26`) e as colunas pelo cabeçalho. Reimportar o mesmo arquivo não duplica lançamentos. A API não guarda o arquivo: o web o reenvia na prévia e na confirmação, e só um resumo (contagens e o relatório de problemas, sem valores) fica no histórico.

Limites: 5 MB, 5.000 linhas por aba e 20.000 linhas no total; arquivos com conteúdo descompactado grande demais também são recusados (`413 PLANILHA_MUITO_GRANDE`). A leitura roda num processo à parte, com teto de 10 s e 512 MB, no máximo 2 por vez, e cada usuário pede até 10 por minuto, uma por vez, somando prévia e importação. Reserve cerca de 2 GB além do uso normal para o pior caso (2 PDFs e 2 planilhas ao mesmo tempo). As migrações rodam sozinhas em `bun run db:migrate` e ao subir a API.

## Variáveis só de teste


`LIMITE_REQUISICOES_TESTE` (inteiro ≥ 1) amplia o limite de 100 requisições por usuário por minuto apenas quando `NODE_ENV=test`; em qualquer outro ambiente é ignorada e a API registra um aviso.

`HCAPTCHA_URL_TESTE` é o endereço do verificador falso usado pelo e2e: ignorada, com aviso no log, fora de `NODE_ENV=test`.

`MP_URL_TESTE` aponta a API para o Mercado Pago falso do e2e: ignorada fora de `NODE_ENV=test`.
