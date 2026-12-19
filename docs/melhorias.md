# Análise de melhorias do Extrato

Revisão de código feita em 2026-12-17, sobre a branch `feat/design-pulso`. Nenhum arquivo do projeto foi alterado além deste relatório.

## Como ler

- **Confirmado**: li o código e o caminho de execução está descrito. Quando rodei algo para comprovar, isso está dito.
- **A verificar**: suspeita que depende de dado, volume ou ambiente que não medi.
- **Esforço**: P (até meio dia), M (1 a 3 dias), G (mais de 3 dias).
- Linhas se referem ao estado atual do repositório.

## Panorama

A base é madura. Isolamento por `usuario_id`, bind variables, Unit of Work, RFC 7807, rotação de refresh token com detecção de reuso, limite de taxa, CSP, advisory lock na migração e testes de integração com PostgreSQL real estão no lugar e coerentes entre si. Não encontrei injeção de SQL, vazamento entre usuários nem segredo no código.

Os achados reais são de **operação ao longo do tempo** (tabelas que crescem sem limpeza, deploy sem volta), de **robustez em borda** (erro 500 evitável, sessão derrubada por corrida) e de **política de login**. Não há achado crítico.

## Os 5 primeiros (impacto em relação ao esforço)

| # | Achado | Prioridade | Esforço |
|---|---|---|---|
| 1 | [M-01] Tabelas de sessão, redefinição, convite e auditoria nunca são limpas | alta | P |
| 2 | [M-02] Linha de fatura com descrição só de símbolos derruba a importação com 500 | média | P |
| 3 | [M-03] Refresh token reaproveitado por corrida ou resposta perdida desloga o usuário | alta | M |
| 4 | [M-04] Erros de constraint do PostgreSQL sem tradução viram 500 | média | P |
| 5 | [M-05] Deploy sem volta automática e backup só no mesmo servidor por padrão | alta | M |

---

## Achados, ordenados por impacto em relação ao esforço

### M-01. Tabelas que só crescem: `refresh_token`, `reset_senha_token`, `convite`, `auditoria` — Confirmado — **Feito (2026-12-18)**: expurgo em `expurgo.ts`, retenção em `docs/operacao.md`

- **Onde**: `apps/api/src/infra/postgres/expurgo.ts:15-31` (só apaga `idempotencia`), `db/migrations/001_schema.sql:70-85` (refresh), `:88-98` (reset), `:100-114` (auditoria). A busca por `DELETE FROM refresh_token|reset_senha_token|auditoria` só acha a exclusão da conta (`refresh-token-repositorio-postgres.ts:103`, `reset-senha-repositorio-postgres.ts:43`).
- **Problema**: cada rotação gera uma linha nova em `refresh_token` (`renovar-sessao.ts:57` → `emitirSessao`). O cliente guarda o access token só em memória (`sessao.ts:29`), então **cada recarga de página** também faz refresh. Linhas usadas, revogadas e expiradas ficam para sempre. `auditoria` recebe uma linha por falha de login (`entrar.ts:31-36`).
- **Impacto**: crescimento linear sem teto. `listarAtivasDoUsuario` (`refresh-token-repositorio-postgres.ts:109-124`) faz subconsulta correlacionada por `familia_id` sobre essa tabela. O custo vai piorando devagar, e o dado é pessoal (`ip`, `user_agent`) retido sem prazo (LGPD: mínimo necessário).
- **Solução**: estender `agendarExpurgo` com `DELETE ... WHERE expira_em < now() - interval '7 days'` em refresh e reset (em lotes, como `expurgarIdempotencia`), convites vencidos há mais de N dias e auditoria de falha de login com mais de 90 dias. Definir a retenção de cada uma em `docs/`.
- **Esforço**: P. **Prioridade**: alta.

### M-02. Descrição de fatura só com símbolos causa 500 — Confirmado por leitura (SQL não executado) — **Feito (2026-12-18)**: `normalizarDescricaoParaGravar` (rótulo `sem descricao`)

- **Onde**: `apps/api/src/modules/statement/domain/parser/parser-generico.ts:8` (regex `(.+?)` aceita qualquer texto), `application/importar-fatura.ts:149` (`normalizarDescricaoItem` sem checagem), `db/migrations/001_schema.sql:434` (`CHECK (descricao_normalizada <> '')`).
- **Comprovado**: rodei `normalizarDescricaoItem` com `'***'`, `'- 1/3'` e `'?'`: as três devolvem `""`.
- **Problema**: uma linha de PDF como `05/12 *** 10,00` vira item com descrição normalizada vazia e viola a constraint no `INSERT`. O erro é `23514`, que `app.ts:76-77` não traduz, então vira 500. O mesmo defeito já foi registrado para recorrência em `.claude/plano/decisoes.md:315`. Hoje o schema compartilhado (`esquemas.ts:27-35`) protege lançamento e recorrência, mas **não** o item de fatura.
- **Impacto**: um PDF com uma linha estranha impede a importação inteira, sem mensagem útil.
- **Solução**: no parser ou em `importar-fatura.ts`, descartar (ou rotular como "sem descrição") itens com normalizada vazia e contar no relatório de problemas. Teste com PDF sintético (já existe `pdf-sintetico`).
- **Esforço**: P. **Prioridade**: média.

### M-03. Reuso de refresh token derruba a sessão em corrida legítima — Confirmado — **Feito (2026-12-17)**: janela de 20 s em `renovar-sessao.ts` (RN-USR-11)

- **Onde**: `apps/api/src/modules/identity/application/renovar-sessao.ts:27-41`; cliente: `apps/web/src/features/auth/sessao.ts:64-91`.
- **Problema**: qualquer token com `usado_em` preenchido revoga **a família inteira**, sem janela de tolerância. O `emVoo` do cliente só evita corrida **dentro de uma aba**. Casos reais:
  1. Duas abas (ou o PWA e uma aba) recarregam juntas: a segunda apresenta o token já rotacionado.
  2. Celular com rede ruim: o servidor rotaciona, a resposta com `Set-Cookie` se perde, o cookie continua o antigo e a próxima tentativa é tratada como roubo.
- **Impacto**: logout inesperado e registro falso de `AUTH_REFRESH_REUSO` na auditoria. O app é de uso no celular, então o segundo caso é o mais provável.
- **Solução**: tolerar reuso do **mesmo** token por 10 a 30 s após `usado_em` (reemitir sem revogar, ou devolver o sucessor da família). Fora da janela, manter a revogação. O teste `sessao.int.test.ts:221` cobre a corrida simultânea; falta o cenário sequencial dentro e fora da janela.
- **Esforço**: M. **Prioridade**: alta.

### M-04. Erros de constraint do PostgreSQL viram 500 — Confirmado — **Feito (2026-12-18)**: `422 DADO_INCONSISTENTE` em `app.ts`

- **Onde**: `apps/api/src/infra/http/app.ts:75-80` traduz só `22021` e `22003`.
- **Problema**: `23514` (check), `23502` (not null) e `23503` (FK) chegam como "erro não tratado", com `logger.error`. Foi assim que o M-02 apareceu. Cada regra nova no banco que o domínio esquecer vira 500.
- **Solução**: tratar a classe `23xxx` em `onError` como 422 genérico (`code` estável, sem repetir texto do banco, que pode conter dado financeiro), mantendo o log em `warn` com o nome da constraint (`erro.constraint`). É rede de segurança: a correção de cada caso continua no domínio.
- **Esforço**: P. **Prioridade**: média.

### M-05. Deploy sem volta automática; backup externo opcional — Feito (2026-12-18)

- **Onde**: `docker/deploy/extrato-deploy.sh:15-27`, `docker/backup/backup.sh:37-43`, `docker-compose.yml:54-60`.
- **Problema**:
  - O script faz `rsync --delete`, `docker compose build` **no servidor** e `up -d --wait`. Se a API nova não ficar saudável, nada volta para a imagem anterior. A migração roda na partida (`docker-compose.yml:55`) e não tem `down`, então a volta de código precisa ser compatível com o schema novo.
  - A imagem é construída no host de produção, não é o artefato testado na CI (regra "construir uma vez e promover").
  - O dump vai para um volume do mesmo host; a cópia externa só acontece se `BACKUP_COPIA_CMD` estiver definido.
  - Há instrução de restauração (`docs/operacao.md:48,57`) e não há teste automático de que o dump restaura.
- **Impacto**: um deploy ruim exige intervenção manual com o app fora do ar; perda do disco perde dados e backups juntos.
- **Solução**: etiquetar a imagem com o SHA e manter a anterior; se `up --wait` falhar, subir a tag anterior. Publicar a imagem na CI e só fazer `pull` no servidor. Tornar `BACKUP_COPIA_CMD` obrigatório em produção (falha de saúde se vazio) e adicionar um job semanal que restaura o último dump num Postgres descartável e roda uma consulta de sanidade. Regra de migração: compatível com a versão anterior (expandir, depois contrair).
- **Esforço**: M. **Prioridade**: alta.

### M-06. Bloqueio por tentativas permite travar a conta de outra pessoa e revela e-mails existentes — Confirmado

- **Onde**: `domain/politica-de-login.ts:16-25`, `application/entrar.ts:48-52` vs `:42-46`; limite por IP em `identity/composicao.ts:70` (10 por 15 min).
- **Problema**: 5 senhas erradas bloqueiam a conta por 15 min (RN-USR-10). Qualquer pessoa que conheça o e-mail pode repetir isso e manter a vítima bloqueada (dois lotes de 5 por janela de IP, ou vários IPs). Além disso, o bloqueio responde `LOGIN_BLOQUEADO` **antes** de checar a senha, e e-mail inexistente nunca chega a esse estado: a diferença de resposta confirma que o e-mail tem conta.
- **Impacto**: negação de acesso dirigida e enumeração de usuários. Em app pessoal com convite fechado o risco é baixo, mas a regra é do produto, não acidente.
- **Solução**: contar falhas por par (e-mail, IP) ou por e-mail com atraso progressivo, em vez de bloqueio total; ou aceitar o risco e registrar a decisão em `docs/` (D-). Se mantiver o bloqueio, responder igual para e-mail inexistente (contador fictício por e-mail normalizado). Decisão de produto antes do código.
- **Esforço**: M. **Prioridade**: média.

### M-07. Access token continua válido até 15 min após logout, troca de senha ou encerramento de sessão — Confirmado

- **Onde**: `identity/http/autenticar.ts:29-32`, `identity/infra/jwt-jose.ts:6` (`ACCESS_TOKEN_TTL_S = 900`). O `jti` é emitido e verificado, mas não é consultado em lugar nenhum.
- **Problema**: o middleware só confere se o usuário está `ATIVO`. Revogar a família de refresh (`trocar-senha.ts:65`, `encerrar-sessao`) não invalida o access token já emitido.
- **Impacto**: token roubado sobrevive à troca de senha por até 15 min. Bloqueio de usuário já vale na hora (RN-USR-06), então o resto da janela é pequeno.
- **Solução**: coluna `tokens_validos_apos timestamptz` em `usuario`, atualizada nessas operações; `consultarAcesso` já faz um `SELECT` por requisição (`consultar-acesso.ts:9`), então basta trazer o campo e comparar com o `iat`. Exige migração (006, na mesma de M-10; a 004 é a de `erro_cliente`, M-14, e a 005 a de veículo e abastecimento, funcionalidade 8).
- **Esforço**: P a M. **Prioridade**: baixa.

### M-08. Cliente sem `staleTime` e com `retry` em erro 4xx — Confirmado — **Feito (2026-12-18)**: `app/cliente-query.ts`; `retry` só não repete 4xx (status 0 e 5xx repetem)

- **Onde**: `apps/web/src/app/provedores.tsx:22` (`retry: 1`, sem `staleTime`); `staleTime` só existe em `lancamentos/api.ts:62`.
- **Problema**: com `staleTime` 0, toda montagem de tela e todo retorno de foco refaz a consulta, em rede móvel. `retry: 1` vale também para 404 e 403, então o detalhe de algo inexistente espera cerca de 1 s a mais antes de mostrar o erro (já anotado em `decisoes.md:117`).
- **Solução**: `staleTime` de 30 s como padrão e `retry: (n, erro) => !(erro instanceof ErroApi && erro.status < 500) && n < 1`. Telas que dependem de dado fresco (conferência de fatura) mantêm 0.
- **Esforço**: P. **Prioridade**: baixa.

### M-09. Login mantém conexão e trava de linha durante o argon2 — Confirmado, impacto a verificar

- **Onde**: `identity/application/entrar.ts:41-54` (`buscarPorIdParaAtualizar` e `hasher.verificar` dentro da transação); `infra/postgres/pool.ts:16-19` (10 conexões, espera de até 60 s).
- **Problema**: cada tentativa segura uma conexão do pool e `FOR UPDATE` na linha do usuário enquanto o hash é verificado (dezenas de ms). Tentativas paralelas contra o mesmo e-mail se enfileiram; com o limite de 10 por IP isso exige vários IPs.
- **A verificar**: medir com `autocannon` 50 logins simultâneos no mesmo e-mail e observar `pg_stat_activity` e a latência p95 de `/health`.
- **Solução, se medir ruim**: verificar a senha fora da transação, depois abrir a transação só para registrar a falha ou o sucesso.
- **Esforço**: M. **Prioridade**: baixa.

### M-10. Consultas de auditoria sem índice adequado — Confirmado (efeito depende do volume)

- **Onde**: `identity/infra/auditoria-consulta-postgres.ts:30-50` filtra por `acao IN (...)` e ordena por `criado_em`; `auditoria-expurgo-postgres.ts:26-31` filtra por `ator_id IS NULL AND alvo_id = $1`. Índices existentes: `001_schema.sql:113-114` (`criado_em`, `ator_id`); não há índice em `alvo_id` nem em `acao`.
- **Impacto**: a tela de auditoria do admin e a exclusão de conta varrem a tabela. Com M-01 resolvido o volume fica contido; sem ele, piora.
- **Solução**: índice parcial `(criado_em DESC) WHERE acao IN (...)` para as ações de conta e `ix_auditoria_alvo (alvo_id)`. Migração 006 (a mesma de M-07).
- **Esforço**: P. **Prioridade**: baixa.

### M-11. Sugestão de estabelecimento percorre todo o prefixo — A verificar

- **Onde**: `ledger/infra/lancamento-repositorio-postgres.ts:345-373` (`ROW_NUMBER() OVER (PARTITION BY estabelecimento_normalizado ...)` antes do `LIMIT`).
- **Problema**: com prefixo de 2 letras (`prefixo.min(2)` em `esquemas.ts:111`) o `WHERE` pode casar boa parte do histórico do usuário, e a janela ordena tudo antes de cortar. O debounce de 250 ms (`lancamentos/api.ts:51`) ameniza.
- **A verificar**: `EXPLAIN (ANALYZE, BUFFERS)` com 50 mil lançamentos de um usuário. Se passar de ~50 ms, trocar por `SELECT DISTINCT ON (estabelecimento_normalizado)` com índice `(usuario_id, estabelecimento_normalizado, criado_em DESC)`.
- **Esforço**: P. **Prioridade**: baixa.

### M-12. Listagem de lançamentos faz `COUNT`/`SUM` e `OFFSET` a cada página — A verificar

- **Onde**: `lancamento-repositorio-postgres.ts:322-345`.
- **Problema**: duas consultas por página, e `OFFSET` fica mais lento nas páginas finais. As duas leituras ocorrem em instantes diferentes, então total e itens podem divergir se algo mudar entre elas (dentro da mesma transação do caso de uso isso só importa em `READ COMMITTED`).
- **A verificar**: só vale mexer se `EXPLAIN` mostrar custo relevante com volume real. Para um orçamento pessoal, `tamanho` máximo 100 e filtros por competência provavelmente bastam.
- **Esforço**: M. **Prioridade**: baixa.

### M-13. Limite de taxa em memória — Confirmado como limitação conhecida

- **Onde**: `infra/http/limite-de-taxa.ts:14` ("instância única").
- **Impacto**: reiniciar a API (cada deploy) zera os contadores de login; escalar para duas instâncias duplica o limite efetivo. Hoje há uma API só, então não é defeito; vira defeito se M-05 levar a dois contêineres lado a lado durante a troca.
- **Solução**: nada agora. Registrar a premissa em `docs/06-arquitetura.md` e só migrar o contador para o banco se houver mais de uma instância.
- **Esforço**: M. **Prioridade**: baixa.

### M-14. Registro de erros do cliente em tabela (`erro_cliente`) — Feito (2026-12-18)

- **Onde hoje**: `apps/web/src/app/main.tsx` renderiza sem `ErrorBoundary`, `window.onerror` nem `unhandledrejection` (busca por esses termos em `apps/web/src` não acha nada). No servidor, `app.ts:68-82` só escreve no log (`logger.error`). Um erro que acontece no celular do usuário não chega a ninguém, a menos que ele avise.
- **Objetivo**: todo erro inesperado no navegador (exceção, promessa rejeitada, falha de renderização, resposta 5xx da API) é enviado à API, que o grava em uma tabela. Periodicamente alguém consulta a tabela, decide quais erros merecem correção e limpa o resto.
- **Princípio de projeto**: o caminho de reporte precisa ser mais simples e mais robusto que o resto do app. Por isso: um endpoint, uma tabela, um arquivo no cliente, nenhuma biblioteca nova, nenhum serviço externo.

**Tabela (migração 004, só `erro_cliente`; M-07 e M-10 ficam na 006)**

```sql
CREATE TABLE erro_cliente (
  id          uuid         NOT NULL,            -- gerado no cliente; torna o reenvio idempotente
  mensagem    varchar(500) NOT NULL,
  pilha       varchar(4000),
  origem      varchar(20)  NOT NULL,            -- 'excecao' | 'promessa' | 'renderizacao' | 'api'
  rota        varchar(200),                     -- só o path, sem query string
  request_id  varchar(64),                      -- quando origem = 'api', liga ao log do servidor
  status_http smallint,
  versao_app  varchar(40),
  user_agent  varchar(300),
  ocorrido_em timestamptz  NOT NULL,            -- relógio do cliente, só informativo
  criado_em   timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT pk_erro_cliente PRIMARY KEY (id),
  CONSTRAINT ck_erro_cliente_mensagem CHECK (mensagem <> '')
);
CREATE INDEX ix_erro_cliente_criado_em ON erro_cliente (criado_em);
```

Sem `usuario_id` e sem IP, de propósito: a triagem precisa do erro, não de quem o teve (LGPD: mínimo necessário), e a exclusão de conta não precisa tocar nesta tabela. Sem coluna de assinatura: o agrupamento é feito na consulta (abaixo).

**Endpoint**: `POST /api/v1/erros-cliente`, **público** (o erro pode ocorrer na tela de login ou com a sessão expirada, e uma falha de autenticação não pode impedir o reporte).

- Corpo validado com zod em `packages/shared`, **truncando** os campos longos em vez de rejeitar (um erro grande demais não pode virar um 400 e ser perdido).
- Limite de corpo (8 KB) e `limitarTaxa` por IP, no mesmo molde de `identity/composicao.ts:138-140` (por exemplo 30 por 15 min). É a defesa contra quem usar o endpoint público para encher o banco.
- `INSERT ... ON CONFLICT (id) DO NOTHING`: o reenvio do mesmo erro é inofensivo.
- Resposta `204` em sucesso e `503` se o banco falhar. Nunca `200` com falha escondida: o cliente decide pelo status se mantém o erro na fila.
- Não pode usar `ErroDeNegocio` para rejeitar conteúdo: dado malformado de reporte é descartado com `warn` e `204`, para o cliente não ficar reenviando algo que nunca vai ser aceito.

**Cliente** (`apps/web/src/lib/relatar-erro.ts`, instalado na **primeira linha** de `main.tsx`, antes de qualquer outro código do app):

1. Captura `window.addEventListener('error')`, `'unhandledrejection'`, um `ErrorBoundary` na raiz (com tela de falha em pt-BR e botão de recarregar) e respostas 5xx do `fetch` da API (com o `request_id` do cabeçalho de resposta, sem corpo da resposta).
2. Grava o erro **primeiro** em uma fila no `localStorage` (máximo 20 itens; ao encher, descarta o mais antigo) e **depois** tenta enviar com `fetch(..., { keepalive: true })`. Item só sai da fila quando a API responde `2xx`.
3. Reenvia o que sobrou na fila no próximo carregamento da página e quando o evento `online` dispara. Sem temporizador, sem `setInterval`.
4. Proteções contra o próprio script causar dano: tudo dentro de `try/catch` que engole a falha do reporte (nunca relança); trava de reentrância (erro durante o reporte não gera novo reporte); deduplicação por mensagem + primeira linha da pilha dentro da mesma página; teto de 10 reportes por carregamento. Um laço de renderização com erro não vira milhares de linhas.
5. Não reporta falha de rede (`TypeError: Failed to fetch`, `offline`) nem `401`/`403`/`404`/`422`: são estados esperados e só gerariam ruído.

**Como cada falha do fluxo é tratada**

| Falha | Efeito | Tratamento |
|---|---|---|
| API fora do ar ou banco indisponível | Reporte não grava | `503`/erro de rede; erro continua na fila e vai no próximo carregamento |
| Sem rede no celular | `fetch` rejeita | Mesmo caminho: fica na fila até `online` |
| Aba fecha logo após o erro | Envio interrompido | Erro já estava no `localStorage`; `keepalive` ajuda o envio em curso |
| Reenvio do mesmo erro | Duplicata | `id` do cliente + `ON CONFLICT DO NOTHING` |
| Laço de erros no navegador | Enxurrada de reportes | Deduplicação, teto por página e `limitarTaxa` no servidor |
| Abuso do endpoint público | Tabela enche | Limite de taxa, limite de corpo, campos truncados, expurgo por data |
| Erro ao reportar | Recursão ou novo erro | `try/catch` e trava de reentrância, sem relançar |
| CSP bloqueia o envio | Nada chega | Mesma origem: `connect-src 'self'` (`docker/nginx.conf.template:30`) já permite; sem script inline |
| Falha na tela de carregamento do bundle | Script nunca roda | **Limite conhecido**: só os logs do nginx enxergam; não tentar cobrir aqui |

**Privacidade (RNF-09, RNF-11)**: o payload leva só `mensagem`, `pilha`, `rota` (sem query string nem ids de recurso quando possível), versão e `user_agent`. Nunca corpo de requisição ou resposta, valor de lançamento, conteúdo de PDF, token ou e-mail. Mensagens de exceção podem citar dados; por isso o truncamento e a retenção curta abaixo.

**Triagem e limpeza**

- Consulta de triagem, na ordem do que mais se repete (rodar por `psql` ou por script `bun run erros:resumo`):

```sql
SELECT mensagem, origem, rota, count(*) AS ocorrencias,
       min(criado_em) AS primeira, max(criado_em) AS ultima
FROM erro_cliente
GROUP BY mensagem, origem, rota
ORDER BY ocorrencias DESC, ultima DESC
LIMIT 50;
```

- Depois de decidir o que tratar, limpar o que já foi analisado: `DELETE FROM erro_cliente WHERE criado_em < $1` com a data da triagem. Fica manual de propósito, porque é a pessoa quem decide.
- Rede de segurança automática: incluir `erro_cliente` no `agendarExpurgo` (junto com M-01, mesmo molde de `expurgarIdempotencia`, em lotes) com retenção de 30 dias. Assim a tabela não cresce se a triagem atrasar.

**O que fica de fora de propósito**: agrupamento por assinatura persistida, painel no app, alertas, envio por e-mail, `source maps` e serviço externo (Sentry e similares). Se a triagem manual virar trabalho demais, aí sim avaliar; com um usuário ou poucos, a consulta acima basta. Erros 5xx do servidor continuam no log do `pino`; o reporte do cliente os cruza pelo `request_id`.

- **Esforço**: M (migração, rota com teste de isolamento de limite de taxa, módulo do cliente com fila, `ErrorBoundary`, expurgo). **Prioridade**: média.

---

## Erros, confirmação de ações e observabilidade

Revisão dirigida a esses três temas (2026-12-17). Três itens de cada, escolhidos por impacto em relação ao esforço. Outros já listados acima: M-04 (traduzir erros `23xxx`) e M-14 (reporte de erros do cliente) são parte deste tema e continuam valendo.

### Tratamento de erro

#### E-01. Erro do pool do PostgreSQL é engolido sem log — Confirmado — **Feito (2026-12-18)**

- **Onde**: `apps/api/src/infra/postgres/pool.ts:23-25` (`pool.on('error', () => {})` e `cx.on('error', () => {})`).
- **Problema**: evitar que o processo caia está certo, mas se o banco reiniciar ou a conexão cair não fica rastro nenhum. O sintoma aparece depois, como 500 sem causa visível.
- **Solução**: receber um `logger` em `criarPool` e registrar em `warn` só `code` e nome do erro, pelo mesmo `serializarErro` de `infra/logger.ts` (o erro do `pg` pode trazer dado da linha, RNF-09). Teste: emitir `error` no pool e verificar uma linha de log sem `detail`.
- **Esforço**: P. **Prioridade**: média.

#### E-02. Sem `uncaughtException` nem `unhandledRejection` — Confirmado — **Feito (2026-12-18)**: `infra/processo.ts`

- **Onde**: `apps/api/src/main.ts` (a busca por esses termos em `apps/api/src` não acha nada).
- **Problema**: uma promessa esquecida deixa o processo num estado indefinido ou o derruba sem log estruturado.
- **Solução**: registrar os dois handlers, logar em `fatal` (com `err`) e encerrar pelo `encerrar()` já existente, com código de saída 1, para o orquestrador reiniciar o contêiner. Extrair a função de instalação para testá-la sem matar o runner.
- **Esforço**: P. **Prioridade**: média.

#### E-03. O usuário nunca vê o `request_id` do erro — Confirmado — **Feito (2026-12-18)**: `ErroApi.requestId` e `codigoDoErro`

- **Onde**: a API devolve `request_id` no problem+json (`infra/http/problema.ts`) e em `X-Request-Id`; `apps/web/src/lib/erros.ts` (`mensagemDoErro`) devolve só o texto genérico em 5xx, e `ErroApi` não guarda o `request_id` (a busca por `request_id` em `apps/web/src` fora de testes não acha nada).
- **Problema**: quando o usuário avisa "deu erro", não há como achar a linha do log.
- **Solução**: ler `request_id` do corpo (ou do cabeçalho) em `ErroApi` e, em 5xx, acrescentar à mensagem "Código: `<id>`" em texto selecionável. Só em 5xx; em 4xx a mensagem de negócio basta. É também o elo que o M-14 usa.
- **Esforço**: P. **Prioridade**: média.

### Confirmação de ações

A cobertura atual é boa (lançamento, cadastro, fatura, convite, sessão e usuário confirmam inline, sem `window.confirm`). Os itens abaixo tratam do que ainda falta.

#### C-01. Nenhuma exclusão pode ser desfeita — Confirmado

- **Onde**: `lancamentos/ConfirmarExclusao.tsx`, `fixos/PaginaFixos.tsx` (`useExcluirRecorrencia`), `a-receber/PaginaResponsavelAReceber.tsx` (`useExcluirAcerto`). Só a conferência de fatura tem "Desfazer" (`PaginaConferencia.tsx`).
- **Problema**: no celular, o toque errado no "Confirmar" é o risco real, e a confirmação prévia não ajuda quando o usuário confirma por reflexo.
- **Solução**: depois de excluir, mostrar "Excluído. Desfazer" por cerca de 8 s. **Decisão de produto pendente**: (a) exclusão lógica no servidor, com expurgo depois (mais segura, exige migração e filtrar em toda consulta); ou (b) recriar o item a partir dos dados guardados no cliente (mais simples, mas o `id` muda e vínculos como acerto ou conferência se perdem). Começar por lançamento.
- **Esforço**: M. **Prioridade**: média.

#### C-02. Confirmação sem mostrar o impacto — A verificar (depende do que a API já devolve)

- **Onde**: `parcelas/PaginaParcelas.tsx` (`useCancelarParcelamento`), `a-receber` (excluir acerto), `fixos` (encerrar e excluir recorrência).
- **Problema**: "Tem certeza?" genérico leva a confirmar sem ler. Para cancelar parcelamento ou excluir recorrência, o que importa é o efeito.
- **Solução**: mostrar a consequência concreta antes do botão perigoso ("12 parcelas futuras, R$ 960,00, serão removidas"; "o saldo de Fulano volta a R$ X"). Se a API não devolver a contagem, calcular no cliente a partir da prévia já carregada.
- **Esforço**: P a M. **Prioridade**: baixa.

#### C-03. Cada confirmação é implementada de um jeito — Confirmado — **Em andamento (2026-12-18)**: `components/ConfirmarAcao.tsx` criado e `ConfirmarExclusao` migrado; faltam `DialogoExcluirUsuario`, `ExcluirFatura`, `FecharFatura` (reabrir) e `ListaCadastro`, uma tela por vez

- **Onde**: `lancamentos/ConfirmarExclusao.tsx`, `admin/DialogoExcluirUsuario.tsx`, `faturas/ExcluirFatura.tsx`, estado `confirmandoReabrir` em `faturas/FecharFatura.tsx`, `cadastros/ListaCadastro.tsx`.
- **Problema**: foco, `Escape`, estado de carregando, erro e rótulo variam de uma para outra. Cada correção de acessibilidade precisa ser repetida.
- **Solução**: componente `ConfirmarAcao` (texto, rótulo do botão perigoso, impacto opcional, `onConfirmar` assíncrono, foco inicial, `Escape`, erro inline) e migrar uma tela por PR, começando por `ConfirmarExclusao`. Pela regra das três repetições já há motivo (são mais de três). Manter o segundo passo "conferido" como extensão do componente.
- **Esforço**: M. **Prioridade**: baixa.

### Observabilidade

#### O-01. O log de requisição não identifica o usuário — Confirmado — **Feito (2026-12-18)**: `usuario_id` no logger do contexto

- **Onde**: `apps/api/src/infra/http/app.ts:33-43` registra `request_id`, método, rota, status e duração; o `usuarioId` só existe no contexto depois do middleware `autenticar` (`identity/http/autenticar.ts`).
- **Problema**: com o `request_id` você acha uma requisição, mas não filtra "tudo que aconteceu com este usuário" quando ele relata um problema.
- **Solução**: depois do `next()`, acrescentar `usuario_id` (só o id numérico, nunca e-mail ou nome) à linha `requisicao` quando `c.get('contexto')` existir. Acrescenta-se também `request_id` e `usuario_id` ao filho do logger usado nos casos de uso. Teste: requisição autenticada loga o id; anônima não loga o campo.
- **Esforço**: P. **Prioridade**: média.

#### O-02. Casos de uso financeiros não deixam rastro no log — Feito (2026-12-18)

- **Onde**: `apps/api/src/application/base-use-case.ts` e `caso-de-uso-financeiro.ts` (o auditor financeiro é sem efeito de propósito, RN-USR-08, e a auditoria cobre só conta e segurança).
- **Problema**: o log mostra "POST /lancamentos 201", mas não qual caso de uso rodou, com que resultado de negócio (`Result` ok ou erro com `code`) nem quanto tempo levou dentro da transação.
- **Solução**: uma linha `info` por execução no `BaseUseCase`: `{ caso_de_uso, usuario_id, resultado: 'ok' | code, duracao_ms }`. **Nunca** valores, descrições, nomes de estabelecimento ou conteúdo de PDF (RNF-09, RNF-11). Isso não é auditoria: não persiste e não é visível ao admin, então não contraria D-04.
- **Esforço**: M. **Prioridade**: baixa.

#### O-03. Consulta lenta não aparece em lugar nenhum — Feito (2026-12-18)

- **Onde**: `apps/api/src/infra/postgres/` (só `statement_timeout` de 30 s em `pool.ts:19`; a busca por `slow` e `lento` não acha nada).
- **Problema**: os itens M-09, M-11 e M-12 estão como "a verificar" justamente porque não há medida. Sem registro de duração, a verificação vira trabalho manual de `EXPLAIN`.
- **Solução**: envolver a execução de consulta do Unit of Work com um cronômetro e logar em `warn` quando passar de 500 ms (limite em variável de ambiente), com o **nome do caso de uso e do repositório**, nunca o SQL com parâmetros. Isso alimenta a decisão dos itens M-09, M-11 e M-12 com número real.
- **Esforço**: P. **Prioridade**: baixa.

### Ordem sugerida para este bloco

1. E-01, E-02, E-03 e O-01 num único PR (P cada, sem migração).
2. M-04 e a primeira fatia de M-14 (`ErrorBoundary` com tela em pt-BR e botão de recarregar).
3. O-03 e O-02, para o M-09, M-11 e M-12 passarem a ser decididos com medida.
4. C-03 antes de C-01 e C-02, para as mudanças de confirmação serem feitas uma vez só; C-01 depende da decisão (a) ou (b) acima.

---

## Testes: o que falta

A cobertura é ampla (unidade, integração com Testcontainers, isolamento por endpoint, e2e e Lighthouse na CI). Faltam casos pontuais ligados aos achados:

| Fluxo | Lacuna | Achado |
|---|---|---|
| Refresh | Reuso sequencial dentro e fora de janela de tolerância; duas abas | M-03 |
| Importação de fatura | Item com descrição normalizada vazia | M-02 |
| HTTP | Violação de constraint `23xxx` devolve problema estável, não 500 | M-04 |
| Expurgo | Remoção de refresh, reset, convite e auditoria vencidos, em lotes | M-01 |
| Deploy | Falha de saúde após `up` volta à imagem anterior; restauração de dump | M-05 |
| Login | Resposta para e-mail inexistente vs e-mail bloqueado | M-06 |
| Reporte de erros (API) | Payload grande é truncado e aceito; reenvio do mesmo `id` não duplica; limite de taxa devolve 429; falha de banco devolve 503 | M-14 |
| Reporte de erros (web) | Erro vai para a fila antes do envio; item só sai após `2xx`; falha de envio não relança; deduplicação e teto por página; fila sobrevive a recarga | M-14 |
| Expurgo | Remoção de `erro_cliente` com mais de 30 dias, em lotes | M-14 |

## Experiência do usuário

Os estados de carregando, vazio e erro estão resolvidos por um componente único (`components/EstadoConsulta.tsx`), os alvos de toque usam `min-h-11` e há avisos de acessibilidade na CI. Não achei lacuna estrutural. O que sobrou:

- M-08 acima (espera extra em erros 4xx, refetch em rede móvel).
- `.claude/plano/decisoes.md:117` lista pendências já conhecidas, por exemplo "ramo `padroes.isError` esconde lista já carregada em refetch falho". Não reconferi cada uma; **a verificar** antes de priorizar.
- O PWA só guarda arquivos estáticos (`vite.config.ts:14-17`): sem rede, o app abre e não mostra nada. Isso é a base da primeira sugestão de funcionalidade abaixo.

## Fora de escopo ou descartado

- `ANTHROPIC_API_KEY` e `ANTHROPIC_MODEL` no `docker-compose.yml:50-51` sem uso no código: **não é defeito**, `docs/06-arquitetura.md:243` já marca como reservado para o fallback com IA.
- Upload de PDF e planilha: limite de corpo, assinatura `%PDF-`, inspeção de zip-bomb e processamento em memória estão corretos.
- Isolamento: repositórios recebem `usuarioId` do contexto, não da requisição; não encontrei exceção.

---

## Funcionalidades novas sugeridas

| # | Funcionalidade | Valor para o usuário | Custo |
|---|---|---|---|
| 1 | Lançar sem internet, com fila de envio | Registrar o gasto na hora, mesmo no metrô ou em local sem sinal, que é o momento em que se esquece | M |
| 2 | **[Adiada]** Cobrança do "a receber" por mensagem | Em um toque, gera o texto com o que cada responsável deve e abre o WhatsApp ou copia | P |
| 3 | Teto por categoria com aviso | Avisa antes de estourar o mês numa categoria, não só no total | M |
| 4 | Lembretes (vencimento da fatura e fixos a confirmar) | Evita juros e esquecimento de fixo de valor variável | M |
| 5 | **[Adiada: usa IA]** Parsers específicos por emissor e fallback com IA na fatura | Menos itens para conferir à mão e menos PDFs rejeitados | G |
| 6 | **[Adiada: IA e mensageria]** Registro de lançamentos por Telegram (depois WhatsApp), com texto, foto e PDF | Lançar em segundos pelo app de mensagens que já está aberto, sem abrir o Extrato | M (texto) a G (foto e PDF) |
| 7 | Lançamentos por tipo e rótulo da fatura | Formulário que muda por tipo (aporte só com valor, receita sem categoria), preenchimento automático e fatura nomeada pelo mês anterior à competência | M |
| 8 | Estatísticas do veículo (km, preço do litro, consumo por período) | Saber quanto o carro consome e roda, sem contar o carro de terceiros | M a G |
| 9 | Layout para computador, edição direta de lançamentos e painel operacional do administrador | Editar vários lançamentos sem abrir cada um e usar a tela larga; o admin vê o estado do sistema, sem dado financeiro (D-04) | M a G |

1. **Lançamento offline — Feito (2026-12-17, ADR-14, RF-LAN-13, HU-28..30).** Fila em IndexedDB, reenvio com a mesma chave e selo de pendente. Texto original da sugestão:

   **Lançamento offline.** Custo M porque o serviço de service worker já existe (`vite-plugin-pwa`) e a API já tem idempotência de lançamento (`rotas-parcelamentos.ts`, `catalogo.ts`). Falta fila em IndexedDB, reenvio ao voltar a rede com a mesma chave de idempotência e indicação de "pendente de envio" na lista. Risco: conflito de competência calculada no servidor; mostrar como provisória até confirmar.
2. **Cobrança por mensagem — Adiada (2026-12-18, fora do plano por envolver WhatsApp).** Custo P: os saldos por responsável já existem (`a-receber`). É montar o texto no cliente e usar `https://wa.me/?text=` ou a área de transferência. Nada novo no backend nem dado novo.
3. **Teto por categoria.** Custo M: hoje `meta_mensal` guarda só uma meta total por competência (`meta-repositorio-postgres.ts`). Precisa de tabela `meta_categoria`, consulta de consumo por categoria (o resumo já agrega) e destaque na tela do mês. Respeitar D-03: só aparece se o usuário ligar.
4. **Lembretes.** Custo M: Web Push exige chaves VAPID, tabela de assinaturas e um agendador no mesmo processo da API. O SMTP já existe e serve como alternativa mais barata (custo P) se o envio por e-mail bastar.
5. **Parsers por emissor e IA — Adiada (2026-12-18, fora do plano por usar IA).** Custo G: o registro de parsers já escolhe por emissor (`parser/registry.ts`), mas só existe o `ParserGenerico`. Exige amostras reais de faturas de cada emissor, testes de caracterização para cada um e, para a IA, decisão sobre enviar o texto da fatura a um serviço externo, o que conflita com D-06 (PDF só em memória) e com a privacidade; precisaria de consentimento e de mascarar dados antes.
6. **Registro de lançamentos por mensagem — Proposta, nada implementado. Adiada (2026-12-18, fora do plano por usar IA e Telegram/WhatsApp).** O usuário manda ao bot "45 mercado no débito", a foto de um comprovante ou um PDF; o sistema interpreta, mostra o que entendeu e só grava depois da confirmação. Começar pelo **Telegram**: a API de bots é gratuita e sem aprovação. O **WhatsApp** exige conta Business da Meta, número dedicado e modelos de mensagem aprovados, então fica como segunda etapa, atrás da mesma porta.

   **Desenho (a validar com ADR antes do código)**
   - **Porta de entrada**: módulo novo `mensageria` (ou `canais` dentro de `importing`), com um adaptador por canal. A interpretação e a gravação são as mesmas para qualquer canal; só o adaptador muda.
   - **Identidade**: o usuário gera um código de pareamento de uso único e curta duração em Ajustes e o envia ao bot. O servidor grava o vínculo `(canal, chat_id) → usuario_id`. Daí em diante o `usuario_id` vem **do vínculo no servidor**, nunca do texto da mensagem (RN-ISO-01..03). Chat sem vínculo recebe só a instrução de pareamento. Desparear apaga o vínculo.
   - **Autenticidade do webhook**: validar o cabeçalho secreto do Telegram (`X-Telegram-Bot-Api-Secret-Token`) e descartar o que não casar; limite de taxa por chat.
   - **Interpretação**: reaproveitar `ANTHROPIC_API_KEY` e `ANTHROPIC_MODEL`, já reservados em `docker-compose.yml:50-51` e em `docs/06-arquitetura.md:243`, via `infra/llm`. Saída forçada por schema zod de `packages/shared`; o modelo **propõe** e o caso de uso de `ledger` **decide e grava**, com as regras de competência e de meio de pagamento. Nada de SQL escrito pelo modelo.
   - **Modelo por entrada**: texto e comprovante nítido com o modelo menor; foto de fatura, PDF escaneado e tabela longa com o maior. Escalar quando a validação falhar ou a confiança for baixa.
   - **Confirmação**: resposta com botões "Confirmar / Corrigir / Descartar" e o resumo (valor, descrição, meio, data, competência). Nada é gravado antes do toque. Valor de fatura inteira exige conferência do total contra a soma das linhas (reaproveitar `importar-fatura`).
   - **Idempotência**: a chave é `(canal, update_id)` do provedor, no mesmo molde da idempotência de lançamento. Reenvio do webhook ou a mesma foto enviada duas vezes não duplica.
   - **Datas e dinheiro**: "hoje" e "ontem" resolvidos em `America/Campo_Grande`; valor em centavos inteiros (ADR-03).

   **Privacidade (decisão obrigatória antes da fase 2)**
   - O texto, a foto e o PDF passam pelo provedor do canal (Telegram e WhatsApp não são ponta a ponta em bots) e pela API do modelo. Isso **conflita com D-06 e RN-FAT-18** (PDF só em memória, sem rede externa) e com RNF-11. Exige consentimento explícito e por canal, registrado, e uma decisão nova (D-) ou ADR.
   - Processar em memória e descartar: não guardar a mídia nem o texto bruto; guardar só o lançamento confirmado. Logs sem texto da mensagem, valor ou conteúdo de arquivo (RNF-09, RNF-11).
   - **Fatura em PDF pelo canal fica por último**, e só se a decisão de privacidade permitir. O app continua sendo o caminho para faturas.
   - Admin continua sem ver dado financeiro de outros usuários (D-04); o vínculo de canal não muda isso.

   **Fases**
   | Fase | Entrega | Custo |
   |---|---|---|
   | 6a | Pareamento, mensagem de texto, confirmação por botões, idempotência | M |
   | 6b | Foto de comprovante | M |
   | 6c | PDF e foto de fatura, ligados à conferência existente | G |
   | 6d | Adaptador do WhatsApp (Meta Cloud API) | M |

   **Protótipo pessoal antes**: um agente fora do repositório, usado só pelo autor pelo terminal do Claude Code e chamando a API com token, valida o schema de extração e o texto de confirmação com dados reais. Ele não faz parte do produto; o que der certo vira a fase 6a. **A credencial do protótipo já existe** (2026-12-17, ADR-15, RF-AUT-09): token de API com escopo mínimo e as rotas `POST /agente/lancamentos` e `GET /agente/cadastros`. O módulo de mensageria da fase 6a não precisa desse token: chamará o caso de uso `CriarLancamento` por dentro da API.

   **Testes a prever**: isolamento (chat de um usuário nunca grava em outro), webhook com segredo errado rejeitado, pareamento expirado e reusado, idempotência por `update_id`, confirmação obrigatória antes de gravar, extração com dados ambíguos ("45" sem descrição) pedindo esclarecimento em vez de gravar, e falha do modelo sem lançamento parcial.

7. **Lançamentos por tipo e rótulo da fatura — Proposta, nada implementado.** Cada tipo (`DESPESA`, `RECEITA`, `ESTORNO`, `APORTE_RESERVA`) passa a aceitar só os campos que fazem sentido para ele e a preencher o resto sozinho, para registrar mais rápido. Pontos principais:
   - O estabelecimento vira "descrição" livre em todos os tipos.
   - O aporte à reserva não tem meio de pagamento nem categoria (a reserva não é dividida por conta), então precisa de `meio_pagamento_id` nulo e de `LEFT JOIN` nas consultas.
   - Receita não usa categoria nem cartão de crédito.
   - O mês de referência é o mês atual: compras até o fechamento (C6, dia 3/12) têm competência de dezembro e a fatura aparece como "Fatura de novembro". A competência não muda; muda só o rótulo.

   Spec completa, com matriz de campos, fatias F1 a F5, perguntas em aberto (Q-1 a Q-5) e critérios de aceitação CA-01 a CA-20: [`spec-lancamentos-por-tipo.md`](spec-lancamentos-por-tipo.md). A fatia F1 (rótulo da fatura) não depende das outras e não exige migração.

8. **Estatísticas do veículo — Feita (2026-12-18): F1 a F3 e F5, API e interface (opção A); a F4, com série além do consumo, fica como melhoria.** Detalhes em `spec-estatisticas-veiculo.md`. O usuário cadastra seus carros e, ao registrar um gasto com combustível, escolhe **opcionalmente** o veículo e informa a quilometragem e o preço do litro. Sem veículo (por exemplo, abastecer o carro de outra pessoa) o lançamento segue como despesa comum e não entra em estatística. Pontos principais:
   - Veículo é cadastro do usuário (nome, combustível padrão, inativar). Os dados do abastecimento ficam em tabela própria, 1:1 com o lançamento; `lancamento` não muda.
   - O bloco "Abastecimento" aparece quando a categoria é marcada como combustível.
   - Consumo (km/l) só é calculado entre dois **tanques cheios**, ponderado por litros, e a amostra é sempre exibida; com dado insuficiente aparece "dados insuficientes", não zero.
   - As estatísticas por período (consumo, km rodados, gasto, preço médio do litro, custo por km) usam a **data do abastecimento**, não a competência.
   - O odômetro de cada veículo cresce com a data; valor incoerente é recusado (ou avisado, ver Q-4 da spec).

   Spec completa, com modelo de dados, fórmulas, contrato da API, fatias F1 a F5, perguntas em aberto (Q-1 a Q-7) e critérios de aceitação CA-01 a CA-23: [`spec-estatisticas-veiculo.md`](spec-estatisticas-veiculo.md). F1 (cadastro) e F2 (registro) já começam a coletar histórico; quanto antes entrarem, mais dado as estatísticas terão.

9. **Layout para computador, edição direta e painel do administrador — feita (2026-12-18): trilho lateral (opção B, ADR-17), Mês em colunas com dia clicável, tabela de lançamentos com edição direta (opção A) e painel operacional do administrador (combinação A+B+C); 5xx, latência e estado do backup ficam para quando houver registro persistido.** Três partes: (9a) barra lateral e colunas a partir de 1024 px, o que ajusta o RNF-16 e pede ADR; (9b) lista de lançamentos como tabela editável no lugar, sem abrir cada item; (9c) painel só com **métricas operacionais** (usuários, importações, erros do cliente, 5xx e latência), porque a D-04 impede o administrador de ver dado financeiro de outros usuários.

   Spec completa, com fatias F1 a F5, perguntas em aberto (Q-1 a Q-5) e critérios de aceitação CA-01 a CA-14: [`spec-layout-desktop.md`](spec-layout-desktop.md).

## Plano de implementação (2026-12-18)

Ordenado por impacto em relação ao esforço e, depois, por dependência. Vale como ordem de execução; substitui a lista anterior.

**Fora do plano por decisão do autor (2026-12-18):** tudo que usa API de IA ou envia mensagem por WhatsApp ou Telegram. São a funcionalidade 6 (registro por mensagem), a parte de IA da 5 (fallback na fatura) e a 2 (cobrança do "a receber", que abre o WhatsApp). Voltam a ser consideradas quando o autor decidir; a 2 poderia voltar só com "copiar texto", sem WhatsApp. Também ficam sem ação agora: M-13 (só registrar a premissa em `docs/06-arquitetura.md`) e os parsers por emissor da funcionalidade 5, que exigem amostras reais (G).

Já feitos e fora da fila: M-03, funcionalidade 1 (lançamento offline), token de API (ADR-15) com limites por papel e por usuário (RN-USR-13), e a Onda 1 inteira.

### Onda 1: robustez sem migração (cerca de 2 dias) — **Feita (2026-12-18)**

| Ordem | Itens | Esforço | Motivo |
|---|---|---|---|
| 1 | M-01 (expurgo), M-02 (descrição vazia na fatura), M-04 (`23xxx` vira 422) em um PR | P+P+P | M-01 tem prioridade alta. M-04 vem antes de qualquer migração nova com `CHECK` (funcionalidades 7 e 8). O expurgo de M-14 entra depois, no mesmo molde. |
| 2 | E-01, E-02, E-03 e O-01 em um PR | P×4 | Sem banco; dão diagnóstico para todo o resto. |
| 3 | M-08 (`staleTime` e `retry`) | P | Poucas linhas; melhora o uso no celular. |

### Onda 2: operação e visibilidade (cerca de 4 a 6 dias)

Spec: [`superpowers/specs/2026-12-18-onda-2-operacao-visibilidade-design.md`](superpowers/specs/2026-12-18-onda-2-operacao-visibilidade-design.md). Plano: [`superpowers/plans/2026-12-18-onda-2-operacao-visibilidade.md`](superpowers/plans/2026-12-18-onda-2-operacao-visibilidade.md). M-14 inteiro entra aqui, com a migração 004 só da tabela `erro_cliente`.

| Ordem | Itens | Esforço | Motivo |
|---|---|---|---|
| 4 | M-05 (deploy com volta, backup externo, teste de restauração) | M | Prioridade alta; antes de acumular mudança de schema. |
| 5 | M-14, começando pelo `ErrorBoundary` com tela em pt-BR; o expurgo de `erro_cliente` entra no `agendarExpurgo` do M-01 | M | O E-03 já entrega o `request_id` que ele usa. |
| 6 | O-03, depois O-02 | P, M | Dão a medida para decidir M-09, M-11 e M-12. |

### Onda 3: ganho de produto barato

| Ordem | Itens | Esforço | Motivo |
|---|---|---|---|
| 7 | Funcionalidade 7, F1 (rótulo "Fatura de novembro") | P | Independente, sem migração; CA-12 a CA-15 da spec. |

### Onda 4: funcionalidades com migração (cerca de 2 semanas)

Numeração das migrações: a 002 é a do token de API, a 003 é a dos limites do token por usuário (RN-USR-13) e a **004 é a de `erro_cliente`, da Onda 2 (M-14)**. A **005 é a de veículo e abastecimento (funcionalidade 8, antecipada em 2026-12-18)**; M-07 e M-10 passam para a 006 e a funcionalidade 7 para a 007.

| Ordem | Itens | Migração | Esforço |
|---|---|---|---|
| 8 | M-07 (`tokens_validos_apos`) e M-10 (índices de auditoria), na mesma migração (M-14 já saiu na Onda 2, com a 004) | 006 | P a M |
| 9 | Funcionalidade 8, F1 e F2 (cadastro de veículo e registro de abastecimento). Antecipadas porque só coletam dado: quanto antes entrarem, mais histórico as estatísticas terão. Q-1 a Q-4 respondidas (recomendações da spec, 2026-12-18). **F1 feita e API da F2 feita (2026-12-18, migração 005); falta a interface da F2.** | 005 | M |
| 10 | Funcionalidade 8, F3 e F4 (cálculo, tela e gráfico) | não | M |
| 11 | Funcionalidade 7, F2 a F5 (formulário por tipo; F4 traz o aporte sem meio). Responder Q-1 a Q-5 da spec antes. | 007 | M |

### Onda 5: depende de decisão ou de medida

| Item | Esforço | Condição |
|---|---|---|
| C-03, depois C-01 e C-02 | M, M, P a M | C-01 precisa da decisão entre exclusão lógica no servidor (a) e recriar pelo cliente (b). |
| M-06 (bloqueio de conta e enumeração de e-mail) | M | Decisão de produto antes do código; risco baixo com convite fechado. |
| M-09, M-11, M-12 | P a M cada | Só se o O-03 mostrar número ruim. |
| Funcionalidades 3 e 4 (teto por categoria, lembretes) | M cada | Sem urgência; escolher pelo uso real. Lembretes por e-mail (SMTP) ou Web Push, nunca por mensageria externa. |
| Funcionalidade 8, F5 (agente e "Completar abastecimento") | M | Depois de F3, quando houver uso. |
| Funcionalidade 9, F1 a F4 (layout de desktop e edição direta) | M a G | Decisão de produto sobre o RNF-16 e desenho das telas; depois do C-03 para a exclusão. Pode subir para depois da Onda 3 se virar prioridade. |
| Funcionalidade 9, F5 (painel operacional do administrador) | P a M | Depois de M-14, O-02 e O-03; só métricas sem dado financeiro (D-04). |

### Primeiro passo

A Onda 1 está feita (2026-12-18: M-01, M-02, M-04, E-01..E-03, O-01 e M-08). O próximo item é a Onda 2, ordem 4 (M-05: deploy com volta e backup externo); spec e plano já escritos (links na seção da Onda 2).

## Pendências do token de API (ADR-15)

- Incluir os tokens de API (sem o segredo) na exportação dos dados da conta (RF-CFG-02).
- Testes a acrescentar: limite diário de 300 e limite por IP; paridade de competência por cartão entre app e agente; CA-13 com meio e responsável inativos; varredura de todas as rotas no CA-07.
- Os limites de taxa seguem em memória (M-13).
