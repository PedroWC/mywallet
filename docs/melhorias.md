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

### M-01. Tabelas que só crescem: `refresh_token`, `reset_senha_token`, `convite`, `auditoria` — Confirmado

- **Onde**: `apps/api/src/infra/postgres/expurgo.ts:15-31` (só apaga `idempotencia`), `db/migrations/001_schema.sql:70-85` (refresh), `:88-98` (reset), `:100-114` (auditoria). A busca por `DELETE FROM refresh_token|reset_senha_token|auditoria` só acha a exclusão da conta (`refresh-token-repositorio-postgres.ts:103`, `reset-senha-repositorio-postgres.ts:43`).
- **Problema**: cada rotação gera uma linha nova em `refresh_token` (`renovar-sessao.ts:57` → `emitirSessao`). O cliente guarda o access token só em memória (`sessao.ts:29`), então **cada recarga de página** também faz refresh. Linhas usadas, revogadas e expiradas ficam para sempre. `auditoria` recebe uma linha por falha de login (`entrar.ts:31-36`).
- **Impacto**: crescimento linear sem teto. `listarAtivasDoUsuario` (`refresh-token-repositorio-postgres.ts:109-124`) faz subconsulta correlacionada por `familia_id` sobre essa tabela. O custo vai piorando devagar, e o dado é pessoal (`ip`, `user_agent`) retido sem prazo (LGPD: mínimo necessário).
- **Solução**: estender `agendarExpurgo` com `DELETE ... WHERE expira_em < now() - interval '7 days'` em refresh e reset (em lotes, como `expurgarIdempotencia`), convites vencidos há mais de N dias e auditoria de falha de login com mais de 90 dias. Definir a retenção de cada uma em `docs/`.
- **Esforço**: P. **Prioridade**: alta.

### M-02. Descrição de fatura só com símbolos causa 500 — Confirmado por leitura (SQL não executado)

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

### M-04. Erros de constraint do PostgreSQL viram 500 — Confirmado

- **Onde**: `apps/api/src/infra/http/app.ts:75-80` traduz só `22021` e `22003`.
- **Problema**: `23514` (check), `23502` (not null) e `23503` (FK) chegam como "erro não tratado", com `logger.error`. Foi assim que o M-02 apareceu. Cada regra nova no banco que o domínio esquecer vira 500.
- **Solução**: tratar a classe `23xxx` em `onError` como 422 genérico (`code` estável, sem repetir texto do banco, que pode conter dado financeiro), mantendo o log em `warn` com o nome da constraint (`erro.constraint`). É rede de segurança: a correção de cada caso continua no domínio.
- **Esforço**: P. **Prioridade**: média.

### M-05. Deploy sem volta automática; backup externo opcional — Confirmado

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
- **Solução**: coluna `tokens_validos_apos timestamptz` em `usuario`, atualizada nessas operações; `consultarAcesso` já faz um `SELECT` por requisição (`consultar-acesso.ts:9`), então basta trazer o campo e comparar com o `iat`. Exige migração 002.
- **Esforço**: P a M. **Prioridade**: baixa.

### M-08. Cliente sem `staleTime` e com `retry` em erro 4xx — Confirmado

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
- **Solução**: índice parcial `(criado_em DESC) WHERE acao IN (...)` para as ações de conta e `ix_auditoria_alvo (alvo_id)`. Migração 002.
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

### M-14. Registro de erros do cliente em tabela (`erro_cliente`) — Proposta, nada implementado

- **Onde hoje**: `apps/web/src/app/main.tsx` renderiza sem `ErrorBoundary`, `window.onerror` nem `unhandledrejection` (busca por esses termos em `apps/web/src` não acha nada). No servidor, `app.ts:68-82` só escreve no log (`logger.error`). Um erro que acontece no celular do usuário não chega a ninguém, a menos que ele avise.
- **Objetivo**: todo erro inesperado no navegador (exceção, promessa rejeitada, falha de renderização, resposta 5xx da API) é enviado à API, que o grava em uma tabela. Periodicamente alguém consulta a tabela, decide quais erros merecem correção e limpa o resto.
- **Princípio de projeto**: o caminho de reporte precisa ser mais simples e mais robusto que o resto do app. Por isso: um endpoint, uma tabela, um arquivo no cliente, nenhuma biblioteca nova, nenhum serviço externo.

**Tabela (migração 002, junto com M-07 e M-10)**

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
| 2 | Cobrança do "a receber" por mensagem | Em um toque, gera o texto com o que cada responsável deve e abre o WhatsApp ou copia | P |
| 3 | Teto por categoria com aviso | Avisa antes de estourar o mês numa categoria, não só no total | M |
| 4 | Lembretes (vencimento da fatura e fixos a confirmar) | Evita juros e esquecimento de fixo de valor variável | M |
| 5 | Parsers específicos por emissor e fallback com IA na fatura | Menos itens para conferir à mão e menos PDFs rejeitados | G |

1. **Lançamento offline — Feito (2026-12-17, ADR-14, RF-LAN-13, HU-28..30).** Fila em IndexedDB, reenvio com a mesma chave e selo de pendente. Texto original da sugestão:

   **Lançamento offline.** Custo M porque o serviço de service worker já existe (`vite-plugin-pwa`) e a API já tem idempotência de lançamento (`rotas-parcelamentos.ts`, `catalogo.ts`). Falta fila em IndexedDB, reenvio ao voltar a rede com a mesma chave de idempotência e indicação de "pendente de envio" na lista. Risco: conflito de competência calculada no servidor; mostrar como provisória até confirmar.
2. **Cobrança por mensagem.** Custo P: os saldos por responsável já existem (`a-receber`). É montar o texto no cliente e usar `https://wa.me/?text=` ou a área de transferência. Nada novo no backend nem dado novo.
3. **Teto por categoria.** Custo M: hoje `meta_mensal` guarda só uma meta total por competência (`meta-repositorio-postgres.ts`). Precisa de tabela `meta_categoria`, consulta de consumo por categoria (o resumo já agrega) e destaque na tela do mês. Respeitar D-03: só aparece se o usuário ligar.
4. **Lembretes.** Custo M: Web Push exige chaves VAPID, tabela de assinaturas e um agendador no mesmo processo da API. O SMTP já existe e serve como alternativa mais barata (custo P) se o envio por e-mail bastar.
5. **Parsers por emissor e IA.** Custo G: o registro de parsers já escolhe por emissor (`parser/registry.ts`), mas só existe o `ParserGenerico`. Exige amostras reais de faturas de cada emissor, testes de caracterização para cada um e, para a IA, decisão sobre enviar o texto da fatura a um serviço externo, o que conflita com D-06 (PDF só em memória) e com a privacidade; precisaria de consentimento e de mascarar dados antes.

## Ordem sugerida de execução

1. M-01, M-02 e M-04 juntos (P cada; um PR de "robustez operacional").
2. M-03 (M) isolado, com teste de janela.
3. M-05 (M), antes do próximo deploy relevante.
4. Decisão de produto sobre M-06; depois M-07, M-10 e M-14 na mesma migração 002. O expurgo de M-14 entra no mesmo PR de M-01. Quanto antes M-14 estiver no ar, mais cedo os próximos itens passam a ser guiados por erro real e não por suspeita.
5. M-08 e, se o volume pedir, M-09, M-11 e M-12 depois de medir.
