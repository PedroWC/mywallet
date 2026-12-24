# Melhorias implementadas

Histórico do que foi **adicionado ou corrigido**, organizado por temporada e onda. É o único lugar onde uma melhoria concluída fica registrada em detalhe. O que ainda está planejado ou pendente vive em [`melhorias.md`](melhorias.md).

## Nomenclatura

- **Temporada (T1, T2, …)**: um ciclo de melhorias com tema próprio e um conjunto de ondas. Só uma temporada está ativa por vez.
- **Onda (T2-O3)**: um grupo de itens entregues juntos, com spec, plano e fechamento próprios. O identificador é `T<temporada>-O<onda>`.
- **Item**: um achado (`M-`, `E-`, `O-`, `C-`) ou uma funcionalidade (`F7`, `#10`, `A1`, `B2`…), com o identificador original da sua origem.
- As regras completas de manutenção estão em `.claude/rules/temporadas-e-ondas.md`.

## Como registrar uma entrega

Ao concluir um item, **mova** o texto de `melhorias.md` para cá (não copie), sob a onda correspondente, com: o que mudou para o usuário ou para a operação, IDs de origem (RF-, RN-, ADR-, D-), migração criada, PRs e documentos atualizados. Use a skill `fechar-onda` no fim de cada onda.

## Índice

| Temporada | Tema | Período | Situação |
|---|---|---|---|
| T1 | Robustez, operação e produto pessoal | 2026-12-17 a 2026-12-19 | Encerrada, com pendências transferidas para a T2 |
| T2 | Aprofundar o produto e abrir para o público | a partir de 2026-12-19 | Em andamento: T2-O1 a T2-O8 encerradas |

---

# Temporada 1: robustez, operação e produto pessoal

Origem: revisão de código de 2026-12-17 sobre a branch `feat/design-pulso`, que não encontrou falha crítica nem vazamento entre usuários. Os achados eram de operação ao longo do tempo, de robustez em borda e de política de login. Na T1 as ondas eram numeradas simplesmente 1 a 5.

## Antes das ondas (já entregue quando a revisão começou)

- **M-03, janela de reuso do refresh token** (RN-USR-11, PR #14): reapresentar o mesmo token em até 20 s do consumo reemite a sessão em vez de revogar a família. Corrida entre abas e resposta perdida em rede ruim não derrubam mais o login.
- **Funcionalidade 1, lançamento offline** (ADR-14, RF-LAN-13, HU-28..30, PR #15): fila em IndexedDB, reenvio com a mesma chave de idempotência e selo de "pendente de envio".
- **Token de API para agente externo** (ADR-15, RF-AUT-09, RN-USR-13, PRs #16 e #22): token `ext_...` de escopo mínimo, rotas `POST /agente/lancamentos` e `GET /agente/cadastros`, limites por papel e ajuste por usuário pelo admin. Migrações 002 e 003.

## T1-O1: robustez sem migração (2026-12-18)

- **M-01** (PR #18): o expurgo diário (`expurgo.ts`) passou a apagar `refresh_token` e `reset_senha_token` vencidos há mais de 7 dias, convites nunca aceitos vencidos há mais de 30 dias e auditoria de falha de login com mais de 90 dias, em lotes. Retenção em `docs/operacao.md`.
- **M-02** (PR #18): linha de fatura com descrição só de símbolos deixou de causar 500; vira "sem descricao" (`normalizarDescricaoParaGravar`) e a conferência mostra a descrição original.
- **M-04** (PR #18): violação de constraint `23xxx` responde `422 DADO_INCONSISTENTE`, sem texto do banco.
- **E-01, E-02, E-03, O-01** (PR #19): erro do pool do PostgreSQL vai ao log em `warn`; handlers de `uncaughtException` e `unhandledRejection` (`infra/processo.ts`) registram `fatal` e encerram com código 1; em 5xx a tela mostra "Código: <request_id>"; a linha de requisição leva `usuario_id`.
- **M-08** (PR #20): `staleTime` de 30 s por padrão e `retry` que não repete 4xx (`app/cliente-query.ts`); a conferência de fatura segue com `staleTime` 0.

## T1-O2: operação e visibilidade (2026-12-18)

- **M-05** (PR #24, #25, #26 e #29): deploy com volta automática para a imagem anterior, imagens publicadas no GHCR, backup com cópia externa opcional, teste de restauração e instruções em `docs/operacao.md`.
- **M-14** (PR #28, migração 004): reporte de erros do cliente. Tabela `erro_cliente`, `POST /api/v1/erros-cliente` público com limite de taxa, `ErrorBoundary` com tela em pt-BR, fila no `localStorage` com reenvio e expurgo de 30 dias.
- **O-02** (PR #28): uma linha `info` por caso de uso (nome, usuário, resultado, duração), sem valores nem texto livre.
- **O-03** (PR #28): log `warn` de consulta lenta, com limite configurável, para decidir M-09, M-11 e M-12 com medida.
- Spec e plano em `docs/superpowers/specs/2026-12-18-onda-2-operacao-visibilidade-design.md` e `docs/superpowers/plans/2026-12-18-onda-2-operacao-visibilidade.md`.

## T1-O3: descartada (decisão do autor, 2026-12-19)

Continha só a funcionalidade 7 F1 (rótulo "Fatura de novembro"). **Não foi feita.** A spec ficou desatualizada com o D-09: com `INICIO_CICLO` a competência já é o mês que o autor chama de fatura, então "rótulo = competência − 1" e os CA-12 a CA-15 (`spec-lancamentos-por-tipo.md`, seção 5) deixaram de valer. Se voltar, essa seção precisa ser reescrita antes do código. As fatias F2 a F5 da funcionalidade 7 não dependiam da F1 e foram para a T2.

## T1-O4: funcionalidades com migração (parcial, 2026-12-18 e 2026-12-19)

- **Funcionalidade 8, estatísticas do veículo** (`spec-estatisticas-veiculo.md`, migração 005): cadastro de veículo (F1), registro de abastecimento na API e na interface (F2), cálculo de consumo e tela (F3) e agente com abastecimento e veículos nos cadastros (F5). A F4 existe só com o consumo.
- **D-09, convenção de competência do cartão** (RN-LAN-03, PR #31, migração 006): fora do plano original. O padrão passa a ser o mês em que o ciclo começa (`INICIO_CICLO`; fecha dia 2, de 03/12 a 02/01 é dezembro), com `FIM_CICLO` como opção em Configurações. Lançamentos já gravados não são recalculados.

## T1-O5: o que já saiu (parcial, 2026-12-18)

- **Funcionalidade 9, layout de desktop** (ADR-17, `spec-layout-desktop.md`, PR #30): trilho lateral a partir de 1024 px, Mês em colunas com dia clicável, tabela de lançamentos com edição direta e painel operacional do administrador, só com métrica sem dado financeiro (D-04). Ficam de fora 5xx, latência e estado do backup, que dependem de registro persistido.
- **C-03, componente `ConfirmarAcao`**: criado e `ConfirmarExclusao` migrado (primeira tela).

## Pendências transferidas da T1 para a T2

Itens da T1 que não foram feitos e seguem em [`melhorias.md`](melhorias.md) (M-06, M-07, M-10, M-13, C-03 e as pendências do token de API foram entregues na T2-O1; a funcionalidade 7 F2 a F5 saiu na T2-O3): condicionais a medida, M-09, M-11 e M-12. Sem onda definida: C-01, C-02, funcionalidades 3 e 4, F4 da funcionalidade 8 além do consumo e a verificação de UX de `decisoes.md:117`.

---

# Temporada 2: aprofundar o produto e abrir para o público

## T2-O1: fechamento e segurança (2026-12-19) — encerrada (2026-12-19)

Spec: `docs/superpowers/specs/2026-12-19-t2-o1-fechamento-e-seguranca-design.md`. Plano: `docs/superpowers/plans/2026-12-19-t2-o1.md`. Migração 007. Branch `feat/t2-o1-migracao-007` (PR ainda não aberto).

- **M-07, corte do access token** (RN-USR; CA-01 a CA-03): a coluna `usuario.tokens_validos_apos` faz o `autenticar` recusar access token com `iat` anterior ao corte. O corte é aplicado em logout, troca e redefinição de senha, encerrar outras sessões e bloqueio de usuário; o token de API não é afetado. O corte é truncado ao segundo (token emitido no mesmo segundo do corte também vale, custo aceito). O cliente renova pelo cookie num 401. Testes: `sessao.int.test.ts`, `http.int.test.ts`, `token-api-revogacao.int.test.ts`, `autenticar.test.ts`.
- **M-10, índice de auditoria** (CA-08): `ix_auditoria_alvo (alvo_id)`. O índice `(criado_em DESC, id DESC)` foi descartado: o planejador prefere `ix_auditoria_criado_em` com ordenação incremental (justificado no cabeçalho da 007). Teste: `migrador.int.test.ts` (EXPLAIN).
- **M-06, atraso progressivo no login** (D-10, RN-USR-14; CA-05 a CA-07): as falhas contam por par (e-mail, IP), exista a conta ou não; sem atraso até a 3ª, depois 1, 2, 4, 8… s, teto de 15 min, com `423 LOGIN_BLOQUEADO_TEMPORARIAMENTE` e `segundosRestantes`. A conta de ninguém é travada por terceiros e e-mail inexistente recebe a mesma resposta. RN-USR-10 passa a valer só na troca de senha e na exclusão da conta; RF-AUT-04, HU-01 #3, UC-01, fluxos (`07`) e `06` alinhados. Testes: `atraso-de-login.test.ts`, `falhas-de-login-memoria.test.ts`, `sessao.int.test.ts`, `http.int.test.ts`, `senha.int.test.ts`.
- **M-13, premissa registrada** em `docs/06-arquitetura.md`: limite de taxa e atraso de login em memória, por processo. A migração do contador fica como E2 na T2-O6.
- **C-03, `ConfirmarAcao`** (CA-09): migrados `ExcluirFatura`, reabrir fatura (`FecharFatura`) e o segundo passo "Inativar" de `ListaCadastro` (409 `CADASTRO_EM_USO`). **Descartado:** `DialogoExcluirUsuario` fica como está, porque exige digitar o e-mail do usuário (RF-USR-07), confirmação mais forte que o `ConfirmarAcao`. Testes: `PaginaConferencia.test.tsx`, `PaginaCadastros.test.tsx`.
- **Pendências do token de API (ADR-15)** (CA-10 a CA-12): os tokens (sem segredo nem hash) entram na exportação da conta (RF-CFG-02, seção `tokensApi`); testes do limite diário de 300 e por IP, da paridade de competência entre app e agente (D-09), de meio e responsável inativos e da varredura de rotas (token de API recebe 401 nas rotas de sessão e admin). Testes: `exportacao.int.test.ts`, `agente.int.test.ts`.
- **#4, modo discreto** (CA-13, CA-14): botão no topo troca todos os valores por "R$ •••", escolha guardada no aparelho (`localStorage`, só `0` ou `1`); leitor de tela anuncia "valor oculto". O texto de compartilhar a conta a receber continua com valores reais, por ser ação explícita. Testes: `modo-discreto.test.tsx`, `e2e/modo-discreto.spec.ts`.
- **Q1, gates de CI** (CA-15 a CA-17): job `cobertura` (≥ 80% em `domain/` e `application/` da API, medido em 92,6%, `scripts/verificar-cobertura.ts`), `openapi:verificar`, varredura de isolamento em todas as rotas (`isolamento/varredura.int.test.ts`, que achou `DELETE /faturas/:id` e `GET /veiculos/:id/estatisticas` sem teste, agora cobertos), teste de migração sobre dados (`migracao-com-dados.int.test.ts`); gitleaks já existia. CA-17 tem como evidência o passo de CI `openapi:verificar`, sem teste próprio. Proteção da branch `main` documentada em `docs/operacao.md`, **não aplicada**.
- **Migração 007** (CA-04): `usuario.tokens_validos_apos` e `ix_auditoria_alvo`, só aditiva, caminho de volta no cabeçalho, `schema_version` 7. `docs/09-modelo-de-dados.md` atualizado.
- **Specs** (CA-18): `docs/spec-divisao-de-lancamento.md` (#10) e `docs/spec-planos-e-cotas.md` (B1, B2), cada uma com critérios e perguntas em aberto; achados da revisão registrados no fim de cada uma. Seção 5 (rótulo da fatura) de `spec-lancamentos-por-tipo.md` retirada. CHANGELOG promovido a 2.0.0 (CA-19).
- **Revisões:** `revisor-seguranca-isolamento` (sem achado alto; risco residual de chute distribuído de senha, aceito e documentado na RN-USR-14), `revisor-regras-de-negocio` (documentos alinhados ao D-10 e à RN-USR-10) e `revisor-fechamento-de-onda`.

**Pendências manuais:** triagem de produção (tabela `erro_cliente` e logs de consulta lenta) não foi possível a partir daqui; aplicar a proteção de branch no GitHub; conferir os 90% de código novo no PR; tag `v2.0.0` a criar quando o usuário pedir; 2 avisos de `!important` em `styles.css` (preexistentes).

**Retrospectiva.** Funcionou: spec e plano aprovados antes do código, e a varredura de isolamento achando lacunas reais. Atrasou: testes de integração instáveis por causa do `iat` em segundos (resolvido emitindo token novo após o corte) e vários passes de revisão de documentação depois do código. Para a T2-O2: atualizar a documentação de produto no mesmo commit da mudança de regra, e prefixar os IDs de critério com a onda nos testes (`T2-O1 CA-07`) para não colidir com os de outras specs.

## T2-O2: visão do dinheiro (2026-12-19) — encerrada (2026-12-19)

Spec: `docs/superpowers/specs/2026-12-19-t2-o2-visao-do-dinheiro-design.md`. Plano: `docs/superpowers/plans/2026-12-19-t2-o2.md`. Sem migração. Branch `feat/t2-o2-visao-do-dinheiro` (PR ainda não aberto).

- **#3, categorias ao longo do ano** (CA-01 a CA-06, CA-18): `GET /relatorios/anual/categorias?ano=` devolve a matriz categoria × mês (despesa − estorno, mesma semântica do resumo do mês, RN-RES-03), com total, variação do último mês sobre o anterior e linha "Sem categoria". Na tela Anual (S-18) aparece como tabela com os três estados e botão "Exportar categorias (CSV)". Testes: `categorias-do-ano.test.ts` (inclui propriedade de 300 casos), `categorias-do-ano.int.test.ts`, `CategoriasDoAno.test.tsx`.
- **#2, projeção dos próximos meses** (CA-07 a CA-12, CA-18): `GET /projecao?meses=` (3 a 12, padrão 6) soma parcelas já gravadas e fixos que cobrem o mês (RN-REC-01) e calcula a sobra pela receita fixa. É estimativa: fixo variável usa o último valor lançado. Tela Parcelas (S-09), com "Falta"/"Sobra" em texto. Testes: `projecao.test.ts`, `projecao.int.test.ts`, `PaginaParcelas.test.tsx`.
- **#5, sugestão de virar fixo e aviso de aumento** (CA-13 a CA-16, CA-18): `GET /recorrencias/sugestoes`. Sugere despesa avulsa com o mesmo estabelecimento em 3 meses seguidos, uma vez por mês, valor dentro de ±10% da mediana; avisa fixo cujo último lançamento subiu 5% ou mais. A tela Fixos (S-08) mostra "Criar fixo" (formulário preenchido) e "Dispensar"/"Entendi"; a dispensa fica no aparelho, por usuário. O Mês mostra "N novidades nos fixos". Testes: `sugestoes-fixo.test.ts`, `sugestoes-fixo.int.test.ts`, `SugestoesDeFixo.test.tsx`, `PendenciasMes.test.tsx`.
- **Isolamento e token de API** (CA-04, CA-11, CA-16, CA-17): dois usuários e ADMIN em `financeiro.int.test.ts`; token de API e pedido sem credencial recebem 401 (`agente.int.test.ts`). OpenAPI regenerado. e2e: `visao-do-dinheiro.spec.ts` (axe).
- **Revisões:** `revisor-seguranca-isolamento` (sem achado alto ou médio; dispensas por usuário, 401 e ADMIN tratados) e `revisor-regras-de-negocio` (fixo com fim futuro passou a contar como ativo; CA-10 da spec corrigido para 400).
- **Descartado, com motivo:** efeito de cada parcela na `PreviaParcelamento` (spec, fora do escopo; vai ao backlog). Teste de propriedade com `fast-check` não foi usado: a dependência não existe no projeto, e a propriedade da matriz usa gerador pseudoaleatório fixo.

**Pendências:** M-09, M-11 e M-12 seguem condicionais ao log de consulta lenta (O-03); triagem de produção manual; estado "carregando" das duas tabelas novas testado só pelo e2e e pelo teste do modo discreto; proteção de branch e 90% de código novo continuam manuais (ver T2-O1).

**Retrospectiva.** Funcionou: spec curta com limiares explícitos e a semântica da matriz amarrada ao resumo do mês. Atrasou: testes de integração com relógio no futuro (token de 15 min) e dois testes antigos que montam rotas à mão, que quebram a cada consulta nova na tela. Para a T2-O3: antes de mexer em tela com várias consultas, usar um auxiliar de rotas padrão nos testes.

## T2-O3: núcleo do lançamento (2026-12-20) — encerrada (2026-12-20)

Spec: `docs/superpowers/specs/2026-12-20-t2-o3-nucleo-do-lancamento-design.md`. Plano: `docs/superpowers/plans/2026-12-20-t2-o3.md`. Migrações 008, 009 e 010. Branch `feat/t2-o3-nucleo-do-lancamento`, um PR para a onda.

- **Funcionalidade 7, lançamentos por tipo** (RN-LAN-12, RN-RES-07, `T2-O3 F7 CA-01..23`): cada tipo pede só o que faz sentido. Aporte à reserva só com o valor (meio nulo, responsável sempre o titular, descrição "Reserva"); receita sem categoria nem crédito; campo que não se aplica responde `422 LANCAMENTO_CAMPO_NAO_APLICAVEL`; o agente registra só despesa e estorno (`LANCAMENTO_TIPO_NAO_PERMITIDO`). Atalhos "Estornar" e "Completar meta"; pendentes só com despesa e estorno. Migração 008. Testes: `tipos-lancamento.int.test.ts`, testes de `FormLancamento`.
- **#10, divisão de lançamento** (RN-DIV-01..07, `T2-O3 #10 CA-D01..D23`): despesa ou estorno dividido entre 2 a 10 responsáveis, por partes iguais (resto de 1 em 1 centavo, a começar pelo principal) ou por valor. Tabela `lancamento_divisao` com FKs compostas e visão `lancamento_parte`, usada por totais por responsável, saldo a receber, extrato, `incluir_terceiros_no_saldo` e CSV; a conferência de fatura segue 1:1 e o ajuste de valor reescala a divisão (piso de 1 centavo). Entra na exportação (`divisoes`). Interface: bloco "Dividir" no formulário, indicação "Dividido em N" na lista e reescala ao editar o valor. Migração 009. Testes: `divisao.int.test.ts`, `divisao-caracterizacao.int.test.ts`, `conferencia.int.test.ts` (CA-D11), `divisao.test.ts` (fast-check), `BlocoDivisao.test.tsx`.
- **#8, etiquetas** (RN-ETQ-01..05, `T2-O3 #8 CA-E01..E14`): cadastro (`GET/POST/PATCH/DELETE /etiquetas`), até 10 por lançamento e 200 por usuário, nome único normalizado; total por etiqueta = despesa − estorno, valor inteiro. Seletor no formulário, filtro e "etiquetar/remover" em lote, tela em Mais → Etiquetas; `etiquetaIds` ausente mantém e `[]` limpa; o agente não etiqueta; exportação com `etiquetas` e `vinculosEtiqueta`. Migração 010. Testes: `etiquetas.int.test.ts`, `etiqueta.test.ts`, `PaginaEtiquetas.test.tsx`.
- **Migrações sobre dados** (F7 CA-16, #10 CA-D12, #8 CA-E13): `migracao-nucleo-do-lancamento.int.test.ts` aplica 008 a 010 sobre banco da versão 007 com aporte antigo (meio e categoria), prova que nada muda, que a 008 falha com mensagem clara e que o banco recusa vínculo entre usuários; CA-09 em `FolhaLancamento.test.tsx`.
- **Isolamento e contrato:** dois usuários e ADMIN na varredura (`etiqueta` em `support/isolamento.ts`), 401 para token de API, OpenAPI regenerado. e2e em 390×844: `nucleo-do-lancamento.spec.ts` (axe).
- **Revisões:** `revisor-seguranca-isolamento` (sem vazamento; corrigido id de etiqueta acima de int4 que dava 500 e o teste de lote que passava pelo motivo errado) e `revisor-regras-de-negocio` (corrigidos o ajuste à fatura que zerava uma parte e o aporte com responsável diferente do titular; RN-DIV-04 esclarece que a edição pela API reenvia a divisão).
- **Descartado, com motivo:** F1 (rótulo) da funcionalidade 7; divisão herdada por fixo e parcelamento e etiqueta herdada (fora do escopo, decisões 18 e Q-5); reescala automática no servidor ao editar o valor (o app reescala; a API exige a divisão com a soma nova).

**Implantação e triagem de produção (2026-12-20).** A v2.1.0 foi implantada (imagens `extrato-api` e `extrato-web` na tag do merge `1e7973a`; log da API: `Migrações aplicadas: [8, 9, 10]`). Triagem pelos logs do Docker (somente leitura): nas 268 requisições da primeira hora, todas deram 200 ou 204, nenhuma passou de 500 ms, e Postgres e web sem erro. Achado novo: `DeprecationWarning` do `pg` na subida ("Calling client.query() when the client is already executing a query"), que vira erro no `pg@9`; registrado no backlog. A tabela `erro_cliente` não foi consultada (o conector não executa SQL) e o fluxo de divisão e etiquetas ainda quase não teve uso real.

**Pendências:** repetir a triagem de `erro_cliente` (consulta do M-14) após alguns dias de uso; limite de 10 etiquetas por lançamento sem proteção no banco (só no caso de uso, travado por `travarVarios`); `GuardaDeCota` (T2-O4) trocará os limites provisórios.

**Retrospectiva.** Funcionou: caracterizar as consultas antes de dividir, a visão `lancamento_parte` (evitou reescrever consultas) e a revisão por agentes, que achou casos de borda reais. Atrasou: fixtures de teste espalhadas quebravam a cada campo novo no DTO e a invalidação de cache das etiquetas só apareceu no e2e. Para a T2-O4: testar a invalidação de consultas derivadas ao mexer em `invalidarFinanceiro`.

## T2-O4: fundação de plataforma (2026-12-20) — encerrada (2026-12-20)

Spec: `docs/superpowers/specs/2026-12-20-t2-o4-fundacao-de-plataforma-design.md`. Plano: `docs/superpowers/plans/2026-12-20-t2-o4.md`. Decisões: ADR-18, D-11 (emenda da RN-USR-08). Migração 011. Branch `feat/t2-o4-fundacao-de-plataforma`.

- **B1, planos e assinatura** (RN-PLA-01, RN-PLA-06, `T2-O4 CA-P01, CA-P08, CA-P09, CA-P11`): tabelas `plano` e `assinatura` (uma por usuário), planos `FUNDADOR` (sem limite, padrão, para as contas existentes), `GRATUITO` e `PESSOAL`; o admin edita planos e assinaturas com motivo (`GET/PUT /admin/planos`, `PUT /admin/usuarios/:id/assinatura`), com auditoria (`PLANO_ALTERADO`, `ASSINATURA_ALTERADA`). Cortesia exige fim futuro e volta ao plano de antes na leitura. Teste da migração sobre dados da 010 e do caminho de volta (`migracao-planos.int.test.ts`).
- **B2, cotas** (RN-PLA-02..04, `T2-O4 CA-P02..P07, CA-P15, CA-P17`): `GuardaDeCota` único, aplicado por `UnitOfWorkComCota` e pelos casos que criam recurso limitado; estouro `422 COTA_EXCEDIDA` com `recurso`, `limite` e `uso`; `SOMENTE_LEITURA`/`CANCELADA` recusam escrita (`CONTA_SOMENTE_LEITURA`); contagem por advisory lock por usuário. O teto fixo de 200 etiquetas virou o limite `etiquetas` do plano. Varredura `declaracoes-de-cota.test.ts` (CA-P04) quebra a CI se um caso de uso financeiro novo não declarar a relação com a cota.
- **D4, auditoria ampliada** (RN-PLA-06, `T2-O4 CA-P08, CA-P09, CA-P20`): toda mudança de plano, de limites ou de assinatura feita pelo admin grava ator, alvo e motivo (`PLANO_ALTERADO`, `ASSINATURA_ALTERADA`), e o pedido de ampliação do usuário grava `AMPLIACAO_SOLICITADA`; as três ações têm rótulo na tela de auditoria.
- **Tela Meu plano e `GET /eu/plano`** (RN-PLA-05, `T2-O4 CA-P10, CA-P12`): plano, status, cortesia, limites e uso, com estados carregando, erro e somente leitura. Isolamento: cada usuário vê só o próprio plano.
- **D2, telas do admin** (D-11, `T2-O4 CA-P10, CA-P19`): Admin → Planos edita nome, situação e limites do catálogo com motivo; na lista de usuários, cada conta mostra plano, situação e contagens de uso (nunca valores), há busca por nome, e-mail ou plano, e "Plano e cota" altera plano, situação, cota extra e cortesia com motivo. e2e em 390×844 com axe.
- **B4, avisos de limite e pedido de ampliação** (`T2-O4 CA-P20`): Meu plano avisa ao chegar a 80% e ao atingir 100% de qualquer limite, e "Pedir ampliação" (`POST /eu/plano/ampliacao`) registra o pedido na auditoria para o admin atender. O upgrade por checkout fica para a T2-O7.
- **Achados da revisão tratados** (`T2-O4 CA-P18, CA-M07`): cortesia de no máximo 1 ano (`CORTESIA_SEM_FIM`); o admin não rebaixa a própria conta (`ASSINATURA_PROPRIA_BLOQUEADA`); troca do plano padrão serializada por advisory lock; `envio_email` expurgado após 90 dias.
- **E1, estado de e-mail verificado** (`T2-O4 CA-M09`): `usuario.email_verificado_em` (migração 011, preenchido nas contas existentes), gravado na criação por convite ou operador e mostrado ao admin na lista de usuários; o cadastro público (T2-O6) grava nulo até a confirmação por link.
- **E1, aviso de mudança de plano** (`T2-O4 CA-M08`): quando o admin muda plano ou situação, o usuário recebe e-mail `AVISO` sem valores.
- **E1, e-mail com registro e alerta** (RN-EML-01, `T2-O4 CA-M01..M06`): 3 tentativas, tabela `envio_email` sem endereço nem conteúdo, painel com `EMAIL_FALHAS_24H` e `EMAIL_NAO_CONFIGURADO`, aviso na subida sem SMTP.
- **Achado na integração:** o driver devolve `jsonb` como texto; a leitura de limites passou a converter (`lerLimites`), com teste (a cota de etiquetas só valia depois disso).
- **Pendências:** link de confirmação de e-mail do cadastro público (T2-O6 A1) e avisos de cobrança e upgrade por checkout (T2-O7); ver `melhorias.md`.

**Retrospectiva.** Funcionou: registrar a relação de cada caso de uso com a cota num mapa verificado por varredura (evitou editar 76 construtores) e os revisores, que acharam lacunas de teste reais. Atrasou: o driver devolve `jsonb` como texto, o que deixou a cota de etiquetas sem efeito até um teste real pegar, e o escopo de E1 e B4, que dependiam de ondas futuras. Para a próxima onda: separar no plano o que depende de outra onda antes de listar como item, e escrever os testes com os IDs da spec desde o início.

## T2-O5: redesign das telas (UX), sem migração (2026-12-21) — encerrada (2026-12-21)

Spec: `docs/superpowers/specs/2026-12-20-t2-o5-redesign-das-telas-design.md`. Plano: `docs/superpowers/plans/2026-12-20-t2-o5.md`. Origem: revisão de 28 telas (`docs/propostas-ux/`). Opção A (a recomendada) em todas as telas. Sem migração e sem endpoint novo. Branch `feat/t2-o5-redesign-das-telas`.

- **UX-11, povoamento das capturas** (`T2-O5 CA-Z01`): `capturar.spec.ts` respeita lançamento por tipo (receita sem categoria, aporte sem meio); payloads validados contra os schemas de `packages/shared`.
- **UX-01, rolagem lateral** (`T2-O5 CA-G01, CA-G02`): `min-w-0` nos pais flex e `overflow-x-auto` só no embrulho da tabela; e2e `sem-rolagem-lateral.spec.ts` confere `scrollWidth ≤ 390` nas telas principais.
- **UX-02, componentes base** (`T2-O5 CA-B01..B11`): `Folha` genérica (portal, foco preso, fundo inerte, rodapé fixo, devolução de foco; `FolhaLancamento` passou a usá-la), `SeletorDeOpcoes`, `Interruptor`, `SeletorDeMes`, `CampoArquivo`, `Segmentado` com ícone, `LinhaDeLista`/`GrupoDeLista`, `CabecalhoSubpagina`, `Avisos.anunciar(texto, {acao})` (desfazer), ícones novos e raios unificados em `rounded-xl`.
- **UX-03, Cadastros** (`T2-O5 CA-C01..C09`): abas com ícone, lista agrupada, formulário e ações em folha, inativos recolhidos e desfazer.
- **UX-04, Fixos** (`T2-O5 CA-F01..F06`): resumo saem/entram, lista por dia do mês, sugestões recolhidas, folha de ações e exclusão com segundo passo. Propriedade com `fast-check` no resumo.
- **UX-05, Configurações** (`T2-O5 CA-K01..K05`): índice com subpáginas (`preferencias`, `meus-dados`, `senha`, `sessoes`, `agentes`, `importar`), aparelho descrito em palavras (`descreverAparelho`) e "Sair" extraído.
- **UX-06, importação** (`T2-O5 CA-I01..I04`): cartão em opções, seletor de mês, campo de arquivo em pt-BR, etapas da planilha, estados de leitura e erro.
- **UX-07, Anual, Reserva e Parcelas** (`T2-O5 CA-A01..A05`): destaque do ano, meses com barra e link para o Mês (`/mes?competencia=`), progresso da meta e das parcelas, tabela sob demanda abaixo de 1024 px.
- **UX-08, Lançamentos** (`T2-O5 CA-D01..D05`): lista agrupada por dia com "Total do dia", detalhe em leitura com "Editar" e "Mais ações" em folha, e Pendentes com categorias rápidas (um toque classifica) e vazio com ação. **Decisão:** o total do dia usa a mesma regra do "Total do filtro" da API (saídas = despesa e aporte; entradas = receita e estorno), com teste de propriedade (soma dos dias = total).
- **UX-09, telas menores** (`T2-O5 CA-M01..M05`): Mais com ícone único por entrada, A receber com total em destaque e inicial, Faturas agrupadas por mês, Item da fatura "Na fatura × No app", Etiquetas e Veículo com vazio e ação.
- **UX-10, Admin** (`T2-O5 CA-X01, CA-X02`): hub em lista e `CabecalhoSubpagina` nas subpáginas; nenhuma requisição nova (D-04) e bloqueio de quem não é ADMIN inalterado.
- **Pendências de UX que dependem de API ou migração** (ficam no backlog): ícone e cor por categoria, "usada em N lançamentos", contagem por status na listagem de faturas, "último acerto" no A receber, folha de acerto e criação de etiqueta em folha, "mais usadas" real nos Pendentes (hoje as primeiras categorias ativas).
- **Verificação:** 774 testes web, lint e typecheck sem erro, 28 e2e em 390×844 verdes, `bun run telas` sem falha. Revisores `revisor-*` não foram acionados nesta sessão (subagentes não autorizados); ficam como pendência do PR.

**Retrospectiva.** Funcionou: componentes base antes das telas e migrar os testes antigos no mesmo commit. Atrasou: testes que dependiam da estrutura antiga das telas e a tabela atrás de "Ver em tabela", que quebrou e2e. Para a próxima onda: listar no plano os e2e que tocam cada tela.

## Hotfix: tema claro/escuro no PWA (2026-12-21)

Fora de onda (a T2-O6 segue planejada). O app seguia só `prefers-color-scheme`, sem controle na interface. **Entregue:** `BotaoTema` (Automático → Claro → Escuro) ao lado do modo discreto, em `AppShell` e `CabecalhoSubpagina`; `ProvedorTema` (`apps/web/src/lib/tema.tsx`, chave `extrato.tema` no `localStorage`, `data-tema` no `<html>`, `theme-color` da barra acompanha); tokens em `styles.css` por `data-tema`; `public/tema-inicial.js` aplica o tema salvo antes da pintura (a CSP do nginx tem `script-src 'self'`, então não pode ser inline). Testes: `apps/web/src/lib/tema.test.tsx`. Sem migração e sem endpoint novo. **Fora do escopo:** campo de tema em Configurações (preferência é só do aparelho, não sincroniza entre aparelhos).

## T2-O6: abertura controlada (2026-12-24) — encerrada (2026-12-24)

Spec: `docs/superpowers/specs/2026-12-20-t2-o6-abertura-controlada-design.md` (emendas 18 a 32). Plano: `docs/superpowers/plans/2026-12-20-t2-o6.md`. ADR-19 e D-12. Migração 012. Branch `feat/t2-o6-abertura-controlada`. **O cadastro segue fechado:** abrir depende dos passos do autor listados em `melhorias.md`.

- **E2, limite de taxa compartilhado** (M-13, RN-USR-14, `T2-O6 CA-E01..E03`): limites e atraso de login contam em `limite_de_taxa`, no PostgreSQL. Banco fora do ar libera os limites gerais e recusa login e cadastro.
- **A2, modo do cadastro** (RN-ABE-01, RN-ABE-06, `T2-O6 CA-C01..C04`): fechado, lista de espera ou aberto em Admin → Cadastro (`GET/PUT /admin/cadastro`), com auditoria e recusa que diz o que falta.
- **A3, teto e lista de espera** (RN-ABE-05, `T2-O6 CA-L01..L03`): teto atingido vira lista de espera; o admin libera até 50 e-mails por vez, e cada um recebe um convite comum.
- **A4, proteção contra abuso** (RN-ABE-02, `T2-O6 CA-A01..A04`): hCaptcha verificado no servidor, domínios descartáveis recusados, limites por IP, e-mail e domínio, com teto próprio para provedores públicos. CSP ampliada só para `hcaptcha.com`.
- **A5, termos e privacidade** (RN-TER-01, RN-TER-02, `T2-O6 CA-T01..T03`): textos em `docs/legal`, servidos em `/termos` e `/privacidade`; aceite por versão, na exportação dos dados, e novo aceite quando o texto muda.
- **A1, cadastro com confirmação de e-mail** (RN-ABE-03, RN-ABE-04, `T2-O6 CA-U01..U05, CA-W01`): `POST /cadastro/solicitar` e `/cadastro/confirmar`; nome e senha só na confirmação. Telas públicas com e2e em 390×844 e axe.
- **E4, cópia externa e alerta** (`T2-O6 CA-B01, CA-B02`): `copia-rsync.sh` com teste na CI, e o painel do admin avisa quando a cópia passa de 36 h ou não existe.
- **Carga leve** (RNF-12, M-09): `bun run carga`. Medido em 2026-12-24 na máquina do autor: leitura com p95 de 74 ms e 20 mil lançamentos, 50 logins simultâneos sem erro.
- **Achado no e2e:** ao liberar o último e-mail da lista, os links dos convites sumiam da tela; corrigido, com teste.

- **Achados das revisões tratados:** token dos links de uso único mascarado no relato de erros e no log de acesso do nginx (valia também para convite e redefinição de senha); domínio com ponto sobrando recusado; `+tag` e pontos do Gmail na mesma cota; expurgo da lista de espera (30 e 180 dias, também na política de privacidade); `Retry-After` em todo 429 do cadastro; aviso na confirmação para continuar só se o e-mail for da pessoa.
- **Verificação:** imagens de produção no Docker, com o hCaptcha real e a CSP do nginx (`/cadastro` em lista de espera); cópia por SSH entre dois contêineres, com chave restrita por `rrsync`.
- **Pendências:** em `melhorias.md` (T2-O6).

**Retrospectiva.** Funcionou: levar ao autor as duas decisões que mudavam a spec (senha na confirmação, teto dos provedores) antes de escrever o A1, e o e2e, que achou os links de convite sumindo da tela. Atrasou: a spec usou IDs de regra que já existiam (`RN-CAD`) e a revisão de segurança só rodou no fim. Para a próxima onda: conferir os prefixos de regra livres ao escrever a spec e rodar o revisor de segurança depois de cada fatia pública.

## T2-O7: cobrança (2026-12-24) — encerrada (2026-12-24)

Spec: `docs/superpowers/specs/2026-12-24-t2-o7-cobranca-design.md`. Plano: `docs/superpowers/plans/2026-12-24-t2-o7.md`. ADR-20 e D-13. Migração 013. PR #44. **A venda segue desligada:** ligar depende dos passos listados em `melhorias.md`.

- **C1, gateway** (RN-COB-01, RN-COB-04 a 07, RN-COB-09, `T2-O7 CA-G01..G06, CA-W01..W10`): Mercado Pago por `fetch`, sem SDK. Cartão que renova sozinho e Pix de um mês, pagos na página dele. O webhook assinado só avisa; o estado vem de consulta, entra uma vez e em ordem, com fila que tenta de novo e conferência diária.
- **C3, pagamento manual** (`T2-O7 CA-C01..C03`): o admin registra o que recebeu por fora e o prazo é estendido.
- **B5 e C4, vencimento** (RN-COB-02, RN-COB-03, RN-COB-10, `T2-O7 CA-V01..V08, CA-I01, CA-I02`): o prazo sai das cobranças pagas; 7 dias de carência e volta ao Gratuito, sem apagar nada, com avisos por e-mail.
- **C2, histórico, cancelamento e desistência** (`T2-O7 CA-H01..H05`): em Meu plano, com devolução total em até 7 dias do primeiro pagamento. Excluir a conta cancela o cartão. A "segunda via" é voltar ao link do Pix pendente; recibo fica na C5.
- **B4, contratar** (`T2-O7 CA-X01..X03`): Meu plano no layout escolhido pelo autor e página pública `/planos`, com e2e em 390×844 e axe.
- **B6, teste e cupom** (RN-TES-01, RN-TES-02, `T2-O7 CA-T01..T03`): 14 dias do plano escolhido pelo admin para conta nova; o cupom soma dias, não desconto.
- **B3, recursos por plano** (RN-FUN-01, `T2-O7 CA-F01..F04`): importação de PDF, relatórios do ano, tokens de API e modo 50/30/20. Exportação ficou de fora: os dados são da pessoa.
- **E4, alerta** (`T2-O7 CA-I03`): painel avisa quando um aviso ou pedido ao gateway está há mais de 1 h sem conclusão, ou quando, nos últimos 7 dias, um pagamento não pôde ser aplicado.
- **Aceite dos termos ao contratar** (RN-COB-08), exigido pela API.

- **Achados das revisões tratados:** assinatura que sobrou no gateway cancelava a que valia; renovação do Pix barrada com a venda desligada; cartão cobrado de conta bloqueada, ou depois de devolver o dinheiro; cupom apagava cortesia de outro plano; aviso que chega antes de o pagamento poder ser consultado era descartado; mudar a carência quebrava a sequência de quem pagou no prazo antigo; a rotina encerrava a assinatura nova de quem volta pelo cartão; cartão autorizado sem período pago não tinha como ser cancelado; checkout abandonado tirava a carência de quem paga por Pix.
- **Achado no e2e:** páginas públicas abertas sem sessão podiam ficar presas em "Carregando…"; corrigido em `sessao.ts`, com teste. O defeito vinha de antes da onda.
- **Verificação:** app real com PostgreSQL e um Mercado Pago falso, no navegador: contratar, voltar sem pagar, pagar, cancelar e desistir. **Não verificado:** o Mercado Pago de verdade, por falta de contas de teste.
- **Pendências:** em `melhorias.md` (T2-O7).

**Retrospectiva.** Funcionou: gateway falso no formato da documentação, usado na integração e no e2e, e revisores de segurança e de regras antes das telas, que acharam os casos em que alguém pagaria sem usar. Atrasou: a prova com o gateway real, que o plano punha primeiro, dependia de credenciais que não foram pedidas na abertura. Para a próxima onda: listar na abertura o que depende de conta externa e obter antes do código.

## T2-O8: administração madura (2026-12-24) — encerrada (2026-12-24)

Spec: `docs/superpowers/specs/2026-12-24-t2-o8-administracao-design.md`. Plano: `docs/superpowers/plans/2026-12-24-t2-o8.md`. ADR-21 e D-14. Migração 017. PR #46. Testes nomeados `T2-O8 CA-M01` a `CA-M08` e `CA-P01` a `CA-P09`.

- **D3, métricas do negócio** (RN-MET-01 a RN-MET-04, RF-USR-11, S-35): `GET /admin/metricas?meses=1..24` e página com um quadro por métrica. Só contagens e valores do serviço. Mês civil de Campo Grande, com o atual parcial. Ativação é 5 lançamentos em 7 dias; ativação e conversão deixam em observação quem ainda está no prazo.
- **D1, papéis SUPORTE e FINANCEIRO** (RN-PAP-01 a RN-PAP-06, RF-USR-10): tabela fixa de permissões, conferida na rota e no caso de uso; rota não declarada fica só para o ADMIN. Só o ADMIN age sobre conta administrativa e vê o link de redefinição; sem SMTP, os demais recebem `EMAIL_NAO_CONFIGURADO`. O último ADMIN fica protegido em qualquer mudança de papel.
- **Contrato:** `link` passou a ser opcional na resposta de `POST /admin/usuarios/:id/link-redefinicao`.
- **Fora da onda, no backlog com o motivo:** D5 (acesso com consentimento) e C5 (nota fiscal e conciliação).

**Revisão e prova.** Revisores de segurança e isolamento, de regras de negócio e de acessibilidade. Papéis e métricas percorridos por e2e no app real, com PostgreSQL descartável. Sem prova: envio por SMTP real.

**Retrospectiva.** Funcionou: entregas independentes em árvores separadas, juntadas uma a uma. Atrasou: conflitos nos documentos comuns a cada junção. Para a próxima: juntar os registros de documentação só no fim.

## Desempenho: faturas e abertura do app (2026-12-24)

Fora de onda, a partir de uma auditoria de desempenho. Sem migração, sem dependência nova e sem mudança de contrato.

- **Lista de faturas** (RNF-12, S-13, RN-FAT-04): eram até 2 consultas por fatura. Agora são três no total: faturas, vínculos (`RepositorioFaturas.vinculos`) e somas pela porta do `ledger` (`LancamentoGateway.totaisDasFaturas`). Com 72 faturas e 20 mil lançamentos vinculados, p50 de 374 para 29 ms.
- **Abertura do mês** (RNF-14): o resumo é pedido com o mês do aparelho, sem esperar `/lancamentos/padroes`; quando o servidor responde, vale o `hoje` dele.
- **Pacote inicial** (RNF-14): 174 para 143 KB gzip. O mês continua no pacote inicial de propósito: sob demanda, a ida a mais ao servidor deixava a abertura mais lenta. Login, Lançamentos e Faturas são adiantados quando são a rota de entrada (`adiantarPagina`).
- **Medição** (RNF-12, RNF-14): `bun run carga` passou a cobrir `/faturas`, e `bun run lighthouse` mede a tela do mês com sessão, também na CI.
- **Limites conhecidos:** abrir `/lancamentos` direto, sem cache, ficou cerca de 70 ms mais lento na rede simulada (150 ms de latência, 1,6 Mbps, CPU 4x). Lançamentos, Faturas, Mais e Configurações passam a ter o risco que as outras telas sob demanda já tinham: se o arquivo não baixar (deploy com a aba aberta, ou rede perdida antes de o service worker guardar tudo), aparece a tela de falha com "Recarregar".

## Correções e funcionalidades avulsas (2026-12-24)

Entregas fora de onda, no mesmo PR da T2-O8 (#46). Migrações 014 (desfazer), 015 (teto) e 016 (lembretes).

- **Reforço de segurança** (RNF-08, RN-USR-15): PDF e planilha lidos num processo à parte (`infra/isolado`), com prazo de 10 s, teto de 512 MB e fila; 10 leituras de planilha por minuto e uma leitura por vez para cada usuário; validações e mesclagens da planilha ignoradas; formato de e-mail mais estrito e o destinatário entregue como endereço único; 3 links de redefinição por hora e e-mail. Provado em contêiner Linux com arquivos sintéticos: a API segue respondendo durante a leitura, e uma planilha de 20 mil linhas leva 0,7 s.
- **Acessibilidade e telas estreitas:** anel de foco inteiro nas listas, prazo do "Desfazer" parado enquanto o botão está em uso, título próprio em cada página da administração e nada deslizando para o lado em 360 px. O que ficou está no backlog de `melhorias.md`.

- **Consulta simultânea no mesmo cliente do `pg`** (triagem da T2-O3): o aviso não vinha da subida da API. Eram cinco `Promise.all` sobre a conexão única da unidade de trabalho (`referencias.ts`, `contexto-geracao.ts`, `listar-cadastros-agente.ts`, `consultar-extrato.ts` e `saldos.ts`), que deixariam de funcionar no `pg` 9. As consultas passaram a ser aguardadas em sequência, sem perda de tempo, porque o driver já as enfileirava. Uma guarda carregada nos testes de integração (`apps/api/test/support/guarda-consulta-simultanea.ts`) falha se o padrão voltar.
- **Limites por IP em IPv6** (RNF-04, RN-USR-14, D-10; era obrigatória antes de abrir o cadastro): as chaves dos limites por IP e do atraso de login usam o bloco /64, com `redeDoIp` no `shared-kernel`. IPv4 mapeado vale pelo IPv4. Auditoria e sessão continuam com o endereço completo.
- **Pendências da cobrança** (T2-O7, RN-COB-01, 07 e 10): pedir o cartão encerra o Pix aberto; conta bloqueada não recebe lembrete de prazo; assinatura pausada pelo Mercado Pago aparece como pausada e pode ser cancelada (`podeCancelarRenovacao` e `renovacaoPausada` em `GET /eu/plano`); quem já paga por Pix renova mesmo se faltar SMTP, termos, dados de quem vende ou preço; e o cartão autorizado no fim da carência espera até 2 dias pela primeira cobrança antes de ser encerrado.
- **Ferramentas de auditoria** (RNF-12, RNF-25): `bun run a11y` abre todas as rotas (um teste falha se uma nova ficar de fora), com a conta vazia e povoada, nos dois temas, em 360 e 1440 px, e lista as violações do axe. `bun run carga` mede dez leituras em separado, inclusive a última página da lista, e aceita `CARGA_LANCAMENTOS`. A primeira varredura achou e corrigiu dois problemas: linhas de Fixos e Faturas cujo rótulo escondia valor e situação do leitor de tela, e uma lista de definição inválida no painel do admin.
- **C-01, desfazer a exclusão de lançamento** (HU-11 #5, RN-LAN-13 a RN-LAN-18, `C-01 CA-01..CA-12`): a exclusão guarda, na mesma transação, uma cópia em `lancamento_excluido`; `POST /lancamentos/:id/restaurar` (só com sessão) a devolve por 10 minutos, com o mesmo id, não conferida. Erros `RESTAURACAO_EXPIRADA` e `RESTAURACAO_INDISPONIVEL` (409); a cota do mês vale. Exportação com a seção `lancamentosExcluidos`; expurgo depois de 1 dia. Migração 014. Testes: `desfazer-exclusao.int.test.ts`, `restaurar-lancamento.test.ts`, `migracao-lancamento-excluido.int.test.ts`, `ConfirmarExclusao.test.tsx`, e2e `nucleo-do-lancamento.spec.ts`. Limites conhecidos: o odômetro (RN-VEI-04) não é revalidado ao desfazer, e quem já passou da cota do mês (por causa de fixos gerados) recebe `COTA_EXCEDIDA`.
- **Lembretes de vencimento por e-mail** (RF-CFG-04, HU-34, RN-LEM-01 a RN-LEM-07, `LEM CA-01..16`): dois lembretes independentes, faturas e contas fixas, desligados por padrão. Módulo novo `lembretes`, com rotina de hora em hora (8h às 20h no fuso da pessoa), que lê `registry`, `statement` e `ledger` por portas e grava `lembrete_enviado` antes do envio, para no máximo um aviso por vencimento mesmo com duas instâncias. Usa a data da fatura importada quando existe. O agendador saiu de `billing` para `infra`. Migração 016, só aditiva; expurgo de 90 dias. Pendente: prova com SMTP real, que depende da configuração do autor.
- **Teto por categoria** (RN-TET-01 a RN-TET-06, RF-TET-01 a RF-TET-03, HU-35, `TETO CA-01` a `CA-11`, e2e `teto-categoria.spec.ts`): teto mensal opcional, com vigência por competência (meses passados mantêm o teto da época). Consumo com o critério do 50/30/20: despesas menos estornos, sem reserva e sem a parte de terceiros, salvo com "incluir terceiros no saldo" ligado. Bloco "Tetos do mês" (S-04), campo na categoria (S-19) e interruptor em Preferências (S-20); desligado, nenhuma tela de uso o menciona. Migração 015 (`meta_categoria` e `parametro_usuario.teto_por_categoria`), só aditiva.
