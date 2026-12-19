# Spec: layout para computador, edição direta de lançamentos e painel do administrador

Status: **F1 implementada (2026-12-18, opção B, ADR-17); F2 a F5 propostas** (2026-12-18). Origem: pedido do autor em conversa. Nenhum código foi lido além das regras do projeto (`.claude/rules/web.md`) e dos requisitos citados; itens marcados *(a confirmar)* dependem de decisão do autor ou de leitura do código.

Registrada em [`melhorias.md`](melhorias.md), funcionalidade 9. Quando for implementada, as regras viram RN- em `03-regras-de-negocio.md`, as histórias entram em `05-historias-de-usuario.md`, as telas em `08-telas.md` e o desenho visual em `10-design-system.md`.

## 1. Problema

O app é mobile first (RNF-16): no navegador do computador ele aparece como a versão do celular esticada, com a barra inferior fixa. Editar muitos lançamentos exige abrir um por um. O autor quer:

- um **layout para computador**, com mais informação por tela;
- **editar lançamentos na própria lista**, sem abrir cada um;
- uma **área de estatísticas para perfis administradores**.

## 2. Decisão de produto que bloqueia a parte 9c

**D-04: o administrador não acessa dados financeiros de outros usuários** (`00-visao-geral.md`; RN-USR-08). Portanto a área do administrador só pode mostrar **métricas operacionais**, nunca valores, lançamentos ou faturas de outra pessoa. Ver Q-1.

## 3. Partes

| Parte | Entrega | Esforço | Depende de |
|---|---|---|---|
| 9a | Layout para computador (sidebar, colunas, densidade) | M | ADR que ajusta o RNF-16 |
| 9b | Edição direta na lista de lançamentos | M a G | 9a, C-03 (`ConfirmarAcao`) |
| 9c | Painel operacional do administrador | P a M | M-14, O-02, O-03; resposta à Q-1 |

### 9a. Layout para computador

- A partir de um ponto de quebra (proposta: 1024 px) a barra inferior dá lugar a uma **barra lateral** com as mesmas destinos (Mês, Lançamentos, Faturas, Mais; "Admin" só para o papel `ADMIN`). Abaixo dele nada muda.
- O conteúdo usa colunas: por exemplo, o resumo do mês ao lado da lista de lançamentos.
- O mobile continua a referência de teste (390×844). O desktop ganha testes de viewport próprios (1280×800).
- O bundle inicial continua ≤ 200 KB gzip (RNF-14): componentes exclusivos de desktop vêm por lazy loading.

### 9b. Edição direta na lista

- Na largura de desktop a lista de lançamentos vira **tabela**; célula de valor, descrição, categoria, responsável, meio e data editável no lugar (clique ou `Enter`), confirma com `Enter`/saída do campo e cancela com `Esc`.
- Reaproveita as rotas de edição existentes; nenhuma API nova. Regras de competência e de fatura fechada continuam no servidor (um lançamento de fatura fechada recusa a edição com a mesma mensagem de hoje).
- Erro de uma célula aparece ligado ao campo (`aria-describedby`) e não perde as outras edições.
- Navegação por teclado (setas, `Tab`) e foco visível; alvo de clique ≥ 44 px também aqui.
- Exclusão passa pelo `ConfirmarAcao` do C-03.
- A fila offline continua só para lançamento novo (ADR-14); edição exige rede.

### 9c. Painel operacional do administrador

Somente agregados sem dado financeiro: usuários por situação, convites pendentes, importações por dia (contagem), erros do cliente agrupados (M-14), taxa de 5xx e latência por rota (O-02, O-03). Acesso só para `ADMIN`, verificado no servidor. Nenhum valor, descrição, estabelecimento ou nome de responsável.

## 4. Perguntas em aberto

| # | Pergunta | Proposta |
|---|---|---|
| Q-1 | O painel pode mostrar algo financeiro? | Não (D-04). Só operacional; mudar isso exige reverter D-04 e ADR de privacidade. |
| Q-2 | Ponto de quebra do desktop? | 1024 px. |
| Q-3 | Todas as telas ganham layout de desktop ou só Mês e Lançamentos? | Começar por Mês e Lançamentos; as demais herdam a sidebar e ficam em coluna única. |
| Q-4 | Edição em tabela cobre todos os campos? | Não: parcelas, fixos e lançamentos de fatura mantêm o formulário completo. |
| Q-5 | O painel precisa de histórico? | Não; só estado atual e últimos 30 dias. |

## 5. Critérios de aceitação

| ID | Dado / Quando / Então |
|---|---|
| CA-01 | Dado viewport 1280×800, quando abro o app autenticado, então a barra lateral aparece e a barra inferior não. |
| CA-02 | Dado viewport 390×844, quando abro o app, então a barra inferior aparece e a lateral não. |
| CA-03 | Dado perfil `USER`, quando a barra lateral renderiza, então não há "Admin". |
| CA-04 | Dado a lista em desktop, quando clico na célula de valor e digito um valor válido seguido de `Enter`, então o lançamento é salvo e o resumo do mês atualiza. |
| CA-05 | Dado uma célula em edição, quando aperto `Esc`, então o valor original volta e nada é enviado. |
| CA-06 | Dado valor inválido, quando confirmo, então a mensagem de erro aparece ligada ao campo e as outras células editadas seguem salvas. |
| CA-07 | Dado lançamento de fatura fechada, quando tento editar a célula, então a edição é recusada com a mensagem do servidor. |
| CA-08 | Dado lançamento de outro usuário, quando a API recebe a edição, então responde 404 (RN-ISO-01..03). |
| CA-09 | Dado a tabela, quando navego só pelo teclado, então consigo alcançar, editar e confirmar qualquer célula e o foco é sempre visível. |
| CA-10 | Dado perfil `ADMIN`, quando abro o painel, então vejo só contagens e métricas operacionais. |
| CA-11 | Dado perfil `USER`, quando chamo a API do painel, então recebo 403. |
| CA-12 | Dado o painel, quando inspeciono as respostas da API, então nenhum campo traz valor, descrição, estabelecimento ou nome de responsável (D-04). |
| CA-13 | Dado a build de produção, quando mede-se o bundle inicial, então ≤ 200 KB gzip. |
| CA-14 | Dado a lista em desktop sem lançamentos, com erro e carregando, então os três estados aparecem como no mobile. |

Cada critério terá teste automatizado nomeado com o ID quando a funcionalidade for implementada.

## 6. Fatias

| Fatia | Entrega | Migração |
|---|---|---|
| F1 | ADR do RNF-16, sidebar e ponto de quebra (9a) | não |
| F2 | Mês e Lançamentos em colunas (9a) | não |
| F3 | Tabela com edição direta de valor e descrição (9b) | não |
| F4 | Demais campos da tabela e teclado completo (9b) | não |
| F5 | Painel operacional (9c), depois de M-14, O-02 e O-03 | possível (métricas), a avaliar |


## Painel operacional do administrador: implementado (2026-12-18)

Combinação escolhida pelo autor a partir dos três protótipos de `docs/design/desktop-f2/`: pontos de atenção no topo (B), indicadores (A) e linha do tempo de 30 dias em que escolher um dia filtra os erros agrupados (C). Rota `GET /admin/painel?dia=AAAA-MM-DD` (só `ADMIN`, 403 para os demais), somente leitura e só com contagens: usuários por situação, convites pendentes e expirados, importações por dia (concluídas e falhas, sem nome de arquivo nem dono) e erros do navegador (M-14) agrupados por mensagem, origem e rota.

**Adiado:** 5xx, latência por rota e consultas lentas (O-02 e O-03 só escrevem no log; falta agregação persistida, provável migração) e o estado do backup (a API não enxerga os marcadores do serviço de backup). A tela avisa disso. A mensagem de erro do cliente já vem truncada pelo M-14; revisar a sanitização antes de ampliar o painel.


## 9a F2 e 9b: implementados (2026-12-18)

- **Mês** (`/mes`) em duas colunas a partir de 1024 px (visão e calendário | totais). O dia do calendário é um link para `/lancamentos?competencia=…&data=AAAA-MM-DD`: o filtro `data` (dia exato) é a única mudança de API desta fatia. Dias futuros não são links.
- **Lançamentos** (`/lancamentos`), a partir de 1024 px, é uma **tabela** (opção A): Data, Descrição, Categoria, Meio, Responsável, Valor, Situação e Ações. Cada célula edita no lugar (`Enter` ou clique abre, `Enter` salva, `Esc` cancela sem enviar, sair do campo salva) pelo `PUT /lancamentos/:id` já existente, sem API nova. Valor inválido mantém o campo aberto com a mensagem ligada por `aria-describedby`. Erro do servidor (por exemplo fatura fechada) fica na célula e não afeta as outras. Parcela e fixo só editam descrição, categoria e responsável na célula (Q-4). Teclado: `Tab` percorre as células; `↑`/`↓` levam à mesma coluna na linha vizinha.
- **Detalhe ao lado:** botão que abre um painel com a linha ativa, "Formulário completo", "Duplicar", "Excluir" (via `ConfirmarAcao`, C-03) e o histórico "Alterações nesta sessão". Com o painel aberto, saem as colunas Meio, Responsável e Situação (estão no painel).
- **Fora do que foi desenhado:** a seleção em lote continua só na lista do celular (a tabela não tem caixa de seleção; "Selecionar" volta à lista). Uma edição de lançamento conferido pela célula mostra a mensagem do servidor; a confirmação do conferido segue no formulário completo.
- A coluna só aparece na largura de computador; abaixo de 1024 px nada muda (CA-14 e os estados vazio, carregando e erro são os da lista).
- Acessibilidade: o nome acessível do botão da célula é o texto visível mais o contexto ("…, Editar valor de Mercado", WCAG 2.5.3); axe sem violação grave em 1280 px.
- Testes: `TabelaLancamentos.test.tsx` (CA-04..CA-07, CA-09, CA-14, Q-4, detalhe ao lado) e E2E em `layout-desktop.spec.ts`.
