# Propostas de UX das telas do Extrato

Data: 20/12/2026 · Situação: **proposta para decisão** (nada foi implementado; o código do app não foi alterado).

Abra o [`index.html`](index.html) no navegador: ele leva a todos os previews e às capturas do estado atual. Os previews são HTML estático e autocontido (CSS e as fontes do app embutidos, sem internet), desenhados em 390 px com os tokens de `apps/web/src/styles.css`, a família de ícones de `components/Icone.tsx` e os padrões de `docs/10-design-system.md` (Pulso, D-08).

## 1. Como a revisão foi feita

1. Leitura de `docs/10-design-system.md`, `docs/08-telas.md` e do código de todas as rotas de `apps/web/src/app/rotas.tsx`.
2. **App rodando de verdade**: com a mesma infraestrutura do `bun run telas` (PostgreSQL descartável, API e Vite), uma conta com 12 meses de dados fictícios e capturas de página inteira em 390 px, `deviceScaleFactor` 1, sem a barra inferior. Estão em [`img/atual/`](img/atual/) (44 capturas). O roteiro de captura ficou fora do repositório (era uma cópia adaptada de `apps/web/telas/capturar.spec.ts`; o povoamento desse spec está desatualizado, ver §7).
3. Nota de 1 a 5 de UX no celular para cada tela, com os problemas citando arquivo e linha.
4. Previews das telas a refatorar, com 2 ou 3 opções nas mais críticas, estados vazio, carregando e erro, e um quadro no modo escuro.
5. Capturas PNG de cada quadro dos previews em [`img/`](img/) (`preview-<tela>--<quadro>.png`).

Não avaliadas em captura: S-02 (aceitar convite), S-03 (recuperar e redefinir senha), S-26 (falha inesperada) e o formulário de acerto (S-16). Seguem o padrão do Entrar e não foram citadas como incômodo.

## 2. Achados transversais

| # | Achado | Onde | Impacto |
|---|---|---|---|
| T1 | **A página inteira rola para o lado.** Em 390 px, o Anual fica com 1.541 px de largura, a Conferência com 453 px e Lançamentos com 429 px. As tabelas estão dentro de `overflow-x-auto`, mas o pai é item de flex em coluna sem `min-w-0`, então cresce até a largura da tabela. | `anual/PaginaAnual.tsx:118`, `anual/CategoriasDoAno.tsx:84`, `parcelas/ProjecaoDosMeses.tsx:29`, `reserva/PaginaReserva.tsx:119`, `faturas/ResumoConferencia.tsx:47` (chips), `lancamentos/PaginaLancamentos.tsx:224` (busca) | Alto: a barra inferior e o título também deslizam; parece quebrado. Correção pequena e independente do redesenho. |
| T2 | **Botões repetidos por item.** Cada cadastro tem Editar, Inativar e Excluir em pílulas de 44 px; cada fixo um ⋯ isolado numa linha própria; cada sugestão de fixo dois botões grandes; cada etiqueta dois botões fantasma. | `cadastros/ListaCadastro.tsx:126-164`, `fixos/PaginaFixos.tsx:132-140`, `fixos/SugestoesDeFixo.tsx`, `etiquetas/PaginaEtiquetas.tsx:99-118` | A lista vira uma parede de botões; ações destrutivas ficam a um toque acidental. |
| T3 | **Formulário no fim da lista.** “Adicionar” e “Editar” abrem o formulário inline, empurrando o conteúdo; o de novo item aparece depois de toda a lista. | `cadastros/ListaCadastro.tsx:183-185`, `fixos/PaginaFixos.tsx:308-319` | Perde-se o contexto; com o teclado aberto o botão Salvar some. |
| T4 | **Subpáginas sem “voltar”.** Só a conferência (“‹Voltar para Faturas”) e o A receber (“‹ Ana”) têm, cada um num estilo. “Ocultar valores” ocupa uma linha inteira acima do título em todas as telas. | `app/layout/AppShell.tsx:31-33` | Navegação depende da barra inferior; 44 px desperdiçados no topo. |
| T5 | **Controles nativos fora do estilo e em inglês.** `type="file"` (“Choose File / No file chosen”) e `type="month"` (“December 2026”). | `faturas/PaginaImportarFatura.tsx:190,213`, `importacao/PaginaImportarPlanilha.tsx:147`, `fixos/FormRecorrencia.tsx:273`, `fixos/PaginaFixos.tsx:205` | Quebra a identidade e a língua da interface. |
| T6 | **`<select>` para poucas opções** (tipo de meio com 5, emissor com 4, combustível com 5, validade do token com 3). | `cadastros/FormMeio.tsx:62`, `FormVeiculo.tsx:47`, `configuracoes/SecaoAcessoAgentes.tsx:162` | Dois toques e uma lista do sistema onde pílulas resolveriam em um. |
| T7 | **Estados vazios fracos.** Pendentes mostra só uma frase solta; Veículo e Etiquetas, uma frase sem ação. | `lancamentos/PaginaPendentes.tsx:125`, `veiculo/PaginaVeiculo.tsx`, `etiquetas/PaginaEtiquetas.tsx:66` | Não orienta o próximo passo (contraria a regra de `.claude/rules/web.md`: vazio = mensagem + ação). |
| T8 | **Detalhes inconsistentes.** `CampoTexto` usa `rounded-lg` e `CLASSE_CAMPO` usa `rounded-xl`; no Mais, Veículo usa o ícone de parcelas, Etiquetas o de pendente, Meu plano o de pessoas; toda categoria usa o mesmo ícone de etiqueta no Mês; setas de mês com caracteres “‹ ›” pequenos em quadrados. | `components/CampoTexto.tsx:26`, `components/classes.ts:12`, `mais/PaginaMais.tsx:39,59-60`, `mes/PaginaMes.tsx:253` | Baixo, mas acumulado dá a sensação de “telas de épocas diferentes”. |

## 3. Inventário e notas

Nota de UX no celular (1 = ruim, 5 = ótima). “Proposta” aponta o preview.

| Tela | Rota | Nota | Problemas principais | Proposta |
|---|---|---|---|---|
| S-19 Cadastros | `/mais/cadastros` | **1,5** | T2, T3; aba “Categorias” cortada em 390 px (`PaginaCadastros.tsx:92`); aba ativa só sublinhada; 12 categorias = 1.648 px; formulário de meio com 5 campos empilhados (`FormMeio.tsx:55-123`); checkbox com rótulo longo (`FormCategoria.tsx:71-74`); exclusão em uso vira um segundo passo inline sem explicação de impacto. | [Lista](preview-cadastros.html) e [formulários](preview-cadastros-formularios.html) |
| S-18 Relatório anual | `/mais/anual` | **1,5** | T1 (1.541 px de largura); tabela de 7 colunas e outra de 13; título da página é só o ano; dois botões de CSV soltos. | [Relatórios](preview-relatorios.html) |
| S-08 Fixos | `/mais/fixos` | **2** | T2, T3; 11 sugestões sempre abertas (2.319 px); “Gerar fixos de 12/2026” no fim; formulário de 9 campos inline (`FormRecorrencia.tsx:121-189`); situação e “Valor varia” em pílulas que quebram linha. | [Fixos](preview-fixos.html) |
| S-20 Configurações | `/mais/configuracoes` | **2** | Página de 2.736 px com 7 assuntos (`PaginaConfiguracoes.tsx:78-150`); 5 botões primários; sessões pelo `userAgent` cru truncado (`SecaoSessoes.tsx:14-16,88`); “Sair” como botão primário no fim. | [Configurações](preview-configuracoes.html) |
| S-11 Importar fatura | `/faturas/importar` | **2** | T5; cartão em `<select>` com “Escolha”; sem estado visual de leitura nem de arquivo escolhido. | [Importação](preview-importacao.html) |
| S-07 Detalhe do lançamento | `/lancamentos/:id` | **2,5** | Abre direto em edição; teclado numérico abaixo do Salvar (`FormLancamento.tsx:1050,1069`); Duplicar, Estornar e Excluir em três botões largos (1.506 px). | [Lançamentos](preview-lancamentos.html) |
| S-09 Parcelas | `/mais/parcelas` | **2,5** | T1; “a vencer por mês” em texto corrido; compras sem progresso visual. | [Relatórios](preview-relatorios.html) |
| S-17 Reserva | `/mais/reserva` | **2,5** | T1 (coluna Saldo cortada); meta em frase sem progresso. | [Relatórios](preview-relatorios.html) |
| S-21 Importar planilha | `/mais/configuracoes/importar` | **2,5** | T5; não mostra os passos seguintes (mapeamento, prévia). | [Importação](preview-importacao.html) |
| S-13 Item da fatura | `/faturas/:id/itens/:itemId` | **2,5** | Hierarquia fraca (título em caixa alta, valores em texto corrido); “✓ Conferido” como caractere. | [Outras telas](preview-outras-telas.html) |
| S-23 Usuários (admin) | `/mais/admin/usuarios` | **2,5** | Ação “[+]” em texto (`PaginaUsuarios.tsx:295-297`); cada usuário com parágrafo de 7 limites. | [Outras telas](preview-outras-telas.html) |
| S-25 Auditoria (admin) | `/mais/admin/auditoria` | **2,5** | Cartões com 4 linhas sem rótulo (`PaginaAuditoria.tsx:19-26`); paginação com botões desabilitados grandes. | Padrão de lista (§2, T2) |
| S-27 Etiquetas | `/mais/etiquetas` | **3** | T2, T7; criar fica no topo como formulário permanente. | [Outras telas](preview-outras-telas.html) |
| S-22 Admin | `/mais/admin` | **3** | Links para as subpáginas soltos no fim (`PaginaAdmin.tsx:13-30`); gráfico vazio sem rótulo. | Padrão de lista (§2) |
| S-24 Convites (admin) | `/mais/admin/convites` | **3** | Formulário de criação domina a tela; lista em cartões com bordas. | Padrão de folha (§2) |
| Planos (admin) | `/mais/admin/planos` | **3** | Limites em parágrafo corrido. | — |
| Veículo | `/mais/veiculo` | **3** | T7. | [Outras telas](preview-outras-telas.html) |
| S-06 Lançamentos | `/lancamentos` | **3,5** | T1 (busca); setas pequenas; nomes longos em 3 linhas; sem agrupamento por dia. | [Lançamentos](preview-lancamentos.html) |
| S-12 Conferência | `/faturas/:id` | **3,5** | T1 (chips); “Fechar fatura” desabilitado muito lavado; boa no resto. | Corrigir T1 |
| S-10 Faturas | `/faturas` | **3,5** | Cartão sem progresso da conferência; sem agrupamento por mês. | [Outras telas](preview-outras-telas.html) |
| S-14 Mais | `/mais` | **3,5** | T8 (ícones); nenhuma informação além do nome. | [Outras telas](preview-outras-telas.html) |
| S-15 A receber | `/mais/a-receber` | **3,5** | Total abaixo da lista; sem identificação visual das pessoas. | [Outras telas](preview-outras-telas.html) |
| S-16 Responsável e acerto | `/mais/a-receber/:id` | **3,5** | “Excluir acerto” como link solto entre os itens (`PaginaResponsavelAReceber.tsx:90`). | Padrão de folha (§2) |
| Pendentes | `/lancamentos/pendentes` | **3** | T7. | [Lançamentos](preview-lancamentos.html) |
| Meu plano | `/mais/plano` | **4** | Boa; só o ícone no Mais. | — |
| S-01 Entrar | `/entrar` | **4** | Simples e correta; sem “mostrar senha”. | — |
| S-05 Novo lançamento | folha | **4** | Tipos em 4 botões com borda (não usa o `Segmentado`); data nativa. | — |
| S-04 Mês | `/mes` | **4,5** | Referência do Pulso; só o ícone igual para todas as categorias e o par Reserva/Comparação com texto apertado. | — |

## 4. Proposta por tela

### Cadastros (S-19) — a mais crítica
[`preview-cadastros.html`](preview-cadastros.html) · [`preview-cadastros-formularios.html`](preview-cadastros-formularios.html)

- **Opção A (recomendada): abas com ícone, lista em grupo e folha inferior.** Uma página só (mantém `?aba=`), seletor de 4 abas que cabe em 390 px, linhas de 52 a 60 px com ícone pelo tipo e resumo na segunda linha, meios agrupados em “Cartões de crédito” e “Contas e outros”, inativos recolhidos, “Novo” no topo. Toque na linha abre a folha com o formulário e “Outras ações” (Inativar, Excluir). Depois de inativar, aviso com “Desfazer” (reativa pela API atual).
- Opção B: hub com contagem e subpáginas por tipo (rotas novas).
- Opção C: linha compacta com menu ⋯ e edição inline (mudança mínima, ganho menor).
- Formulários: tipo do meio em 5 opções com ícone, fechamento e vencimento lado a lado, emissor com ajuda (“usado para ler o PDF da fatura”), campos de crédito somem nos outros tipos com aviso; categoria com interruptor de combustível; grupo do orçamento **só com o modo 50/30/20 ligado** (D-03, RN-ORC-01); titular explica por que não tem Inativar/Excluir; exclusão de cadastro em uso (`CADASTRO_EM_USO`) vira folha com Inativar como ação principal.

### Anual, Reserva e Parcelas (S-18, S-17, S-09)
[`preview-relatorios.html`](preview-relatorios.html)

- Corrigir T1 em qualquer caso.
- **Opção A (recomendada):** herói do ano (“Em 2026 sobraram”), totais em três colunas e lista de meses com barra de uso da renda e o saldo; categorias com minigráfico de 12 meses. Tabela completa fica no layout de computador e no CSV.
- Opção B: tabela com uma métrica por vez (pílulas Receitas/Despesas/Reserva/Saldo).
- Reserva: herói, cartão da meta com progresso, evolução em lista com barra. Parcelas: “já comprometido” em barras empilhadas (parcelas + fixos) com “Ver em tabela”, e cada compra com progresso.

### Configurações (S-20)
[`preview-configuracoes.html`](preview-configuracoes.html)

- **Opção A (recomendada):** índice curto (mesmo padrão do Mais) com subpáginas: Preferências, Meus dados, Senha, Sessões, Acesso para agentes. Modo 50/30/20 liga direto no índice. Sessões com nome legível (“iPhone · Safari”, parse do `userAgent` no cliente). Sair em vermelho, separado.
- Opção B: página única com seções recolhíveis.

### Fixos (S-08)
[`preview-fixos.html`](preview-fixos.html)

- **Opção A (recomendada):** resumo “saem/entram todo mês” (soma em centavos no cliente), cartão “Gerar fixos de dezembro”, lista ordenada pelo dia, sugestões recolhidas numa linha (abertas: uma linha cada, Criar e X). Ações (Editar, Pausar, Encerrar, Excluir) e formulário em folha; formulário em pares lado a lado e tipo em segmentado.
- Opção B: agrupada por tipo com subtotal.

### Importação (S-11, S-21)
[`preview-importacao.html`](preview-importacao.html): cartões como opções de um toque, mês com setas, área de arquivo grande em pt-BR (input nativo oculto, acessível), estados de leitura, erro, “já existe” (em folha) e sem cartão.

### Lançamentos, detalhe e pendentes (S-06, S-07)
[`preview-lancamentos.html`](preview-lancamentos.html): lista agrupada por dia com o total do dia, busca flexível e filtros em pílulas; **detalhe em modo leitura** com “Editar” abrindo a folha do Novo lançamento; Pendentes com vazio positivo e classificação por chips.

### Padrões e outras telas
[`preview-outras-telas.html`](preview-outras-telas.html): cabeçalho de subpágina (“‹ Mais” + “Ocultar valores” na mesma linha), Mais com ícones corretos e informação à direita, A receber com herói, Faturas agrupadas por mês com progresso, Item da fatura com “na fatura × no app” lado a lado, Etiquetas, Veículo vazio e Usuários compactos.

## 5. Ordem de implementação sugerida

Esforço: **P** até 1 dia · **M** 2 a 3 dias · **G** 4 dias ou mais (com testes, a11y e e2e em 390×844).

| Ordem | Entrega | Esforço | Por quê |
|---|---|---|---|
| 1 | **Corrigir a rolagem lateral (T1)** em Anual, Reserva, Parcelas, Conferência e Lançamentos, com e2e que confere `scrollWidth ≤ 390`. | P | Bug visível, correção pequena, independente do resto. |
| 2 | **Componentes base**: `Folha` (extraída da `FolhaLancamento`), `LinhaDeLista`, `CabecalhoSubpagina`, `SeletorDeOpcoes` (pílulas/ícones com `role="radiogroup"`), `Interruptor`, `AvisoComDesfazer`; ícones novos na `Icone`. | M | Tudo o que vem depois usa. |
| 3 | **Cadastros, opção A** (lista + 4 formulários em folha + estados). | M | A tela que mais incomoda; usa só a API atual. |
| 4 | **Fixos, opção A.** | M | Segunda pior; reaproveita a folha e a linha. |
| 5 | **Configurações, opção A** (rotas novas e parse do `userAgent`). | M | Página mais longa do app. |
| 6 | **Importar fatura e planilha.** | P–M | Remove os controles em inglês. |
| 7 | **Anual, Reserva e Parcelas, opção A.** | M | Depois de T1, é melhoria de leitura. |
| 8 | **Detalhe do lançamento em modo leitura** e lista agrupada por dia. | M | Mexe no formulário mais complexo (`FormLancamento.tsx`, 1.112 linhas). |
| 9 | Mais, A receber, Faturas, Item da fatura, Etiquetas, Veículo, Pendentes. | P cada | Ajustes menores sobre os componentes do item 2. |
| 10 | Admin (Usuários, Convites, Auditoria, Planos). | P–M | Só o administrador vê. |

Encaixe decidido (2026-12-20): onda própria T2-O5, antes da abertura (T2-O6), com todos os itens, opção A em todas as telas.

## 6. Riscos

- **Testes de tela.** Os testes atuais procuram botões por nome (“Editar”, “Inativar”, “Excluir”, “Adicionar”) na lista; com a folha, todos precisam abrir a linha primeiro. Há 372 linhas em `PaginaCadastros.test.tsx` e 318 em `PaginaFixos.test.tsx`. Planejar a atualização junto, não depois.
- **e2e e capturas.** `apps/web/e2e/*.spec.ts` e `apps/web/telas/capturar.spec.ts` navegam por esses botões; atualizar no mesmo PR.
- **Foco e leitor de tela na folha.** Abrir, prender o foco, `Escape`, devolver o foco à linha. A `FolhaLancamento` já resolve; extrair sem regredir.
- **Teclado virtual.** Folha com formulário precisa subir com o teclado (`visualViewport`); testar em iOS Safari e Android Chrome.
- **Tela larga (≥ 1024 px, ADR-17).** A folha deve virar painel lateral ou diálogo; listas em grupo continuam boas no trilho.
- **Modo 50/30/20 (D-03).** Grupo do orçamento só aparece com o modo ligado; manter o teste que garante isso.
- **Rotas novas (Configurações, opção B de Cadastros).** Atualizar links internos e o `useTituloDaRota`.

## 7. Fora do escopo e sinalizações

- **Exige API ou migração (não usado nos previews principais):** ícone e cor por categoria (coluna nova em `categoria`); “usada em N lançamentos” nos cadastros; contagem de itens por status na listagem de faturas; “último acerto” na listagem do A receber. Cada preview marca essas dependências numa nota vermelha.
- **Front só, mas a confirmar:** Mês aceitar a competência na URL (para o toque no mês do Anual); chips de categoria em Pendentes (categorias mais usadas calculadas no cliente).
- **Achado à parte:** o povoamento de `apps/web/telas/capturar.spec.ts` está desatualizado: falha com `LANCAMENTO_CAMPO_NAO_APLICAVEL` porque cria receita com categoria e aporte à reserva com meio de pagamento (regras da spec de lançamentos por tipo). `bun run telas` não roda até isso ser corrigido.
- O Mês (S-04) e o Novo lançamento (S-05) ficaram fora do redesenho: já seguem o Pulso.

## 8. Arquivos

```text
docs/propostas-ux/
├── README.md                              este relatório
├── index.html                             entrada: links e miniaturas
├── preview-cadastros.html                 S-19 lista: opções A/B/C, estados, modo escuro
├── preview-cadastros-formularios.html     S-19 formulários em folha
├── preview-relatorios.html                S-18 (A/B), S-17, S-09
├── preview-configuracoes.html             S-20 (A/B)
├── preview-fixos.html                     S-08 (A/B), folhas, vazio
├── preview-importacao.html                S-11, S-21
├── preview-lancamentos.html               S-06, S-07, pendentes
├── preview-outras-telas.html              padrões, S-14, S-15, S-10, S-13, S-27, veículo, S-23
└── img/
    ├── atual/                             44 capturas do app hoje (390 px, página inteira)
    └── preview-<tela>--<quadro>.png       59 capturas dos quadros dos previews (390 px)
```
