# Layout para computador (9a): três opções

Protótipos da parte 9a de [`spec-layout-desktop.md`](../../spec-layout-desktop.md) para as telas Mês (S-04) e Lançamentos (S-06) a partir de 1024 px. Abaixo de 1024 px volta a barra inferior. Cada arquivo abre direto no navegador, sem build. O botão "Controles do protótipo", no canto inferior direito, alterna entre os estados com dados, carregando, vazio e erro, entre os perfis usuário e administrador (o item "Admin" só aparece para administrador), entre os temas claro, escuro e do sistema, e liga ou desliga o modo 50/30/20. Os mesmos ajustes funcionam pela URL, por exemplo `opcao-a.html?tema=escuro&estado=vazio#lancamentos`.

As três opções usam só os tokens de cor de `docs/10-design-system.md`, números em JetBrains Mono, nenhuma sombra fora da barra inferior e nenhum gradiente. Elas passaram no axe (WCAG 2.2 AA) em 1280, 1024 e 390 px, nos dois temas e nos quatro estados, sem rolagem horizontal.

## A. Painel em duas colunas ([opcao-a.html](opcao-a.html))

Barra lateral expandida com "Novo lançamento". No Mês, o herói fica numa coluna à esquerda e acompanha a rolagem; calendário e categorias ficam à direita. Lançamentos vira tabela, com o total e os filtros sempre à vista numa coluna à direita.

- **Pró:** é a mais densa e a que mais aproveita a largura. A tabela já é a base da edição direta do 9b (CA-04 a CA-09), então nada precisa ser refeito depois.
- **Pró:** os filtros ficam visíveis o tempo todo, e o herói continua na tela enquanto você rola o mês: "um número manda".
- **Contra:** dá mais trabalho, porque são dois layouts novos (Mês em grade e a tabela com consulta por contêiner). Em 1024 px a tabela volta ao formato de lista compacta.
- **Contra:** a coluna de filtros fixa ocupa 248 px mesmo quando ninguém está filtrando.

## B. Trilho e painel de detalhe ([opcao-b.html](opcao-b.html))

Trilho de ícones com rótulo (a barra inferior em pé). O Mês ganha uma faixa do herói e uma grade de três colunas. Clicar num dia do calendário ou numa categoria abre um painel à direita com os lançamentos. Lançamentos vira lista agrupada por dia, e o detalhe e a edição acontecem no painel; as setas ↑ e ↓ percorrem a lista.

- **Pró:** deixa a maior área útil para o conteúdo e permite ir do resumo ao detalhe sem sair da tela.
- **Pró:** o trilho reproduz a barra do celular, então quem usa os dois reconhece os destinos.
- **Contra:** o painel de edição concorre com a edição na célula do 9b: seriam dois jeitos de editar, ou o 9b muda de forma.
- **Contra:** o dia clicável no calendário é um comportamento novo, que vai além de layout. Com o painel aberto em 1024–1279 px, a grade cai para duas colunas.

## C. Coluna de leitura e painel contextual ([opcao-c.html](opcao-c.html))

Barra lateral com o seletor de mês, que vale para Mês e Lançamentos ao mesmo tempo. A coluna central tem 640 px e segue a mesma ordem do celular. A partir de 1280 px aparece um painel com contexto: últimos lançamentos e faturas no Mês; "Seu mês" e as despesas do filtro em Lançamentos.

- **Pró:** é a de menor esforço e risco, porque reaproveita os componentes atuais na mesma ordem e os testes do celular continuam valendo.
- **Pró:** o seletor de mês único evita que Mês e Lançamentos mostrem meses diferentes.
- **Contra:** a coluna de 640 px não comporta a tabela do 9b, então seria preciso mudar o layout de novo depois.
- **Contra:** em 1024–1279 px o painel some e o ganho é pequeno. Além disso, o seletor de mês muda de lugar entre o celular e o computador.

## Recomendação

**A.** Ela entrega o que o autor pediu (mais informação por tela), já prepara o 9b sem retrabalho e mantém o herói como elemento principal. Se o prazo apertar, a C é o caminho seguro: dá para entregá-la primeiro e migrar Lançamentos para a tabela da A quando o 9b começar. Da B, vale aproveitar uma ideia em qualquer opção: abrir os lançamentos de um dia ao clicar no calendário (comportamento novo, ver pendências).

## Tokens novos propostos (só de layout, nenhuma cor)

| Token | Valor | Uso |
|---|---|---|
| `--pagina-x` / `--pagina-y` | 16/16 → 32/28 (≥ 1024) → 40/28 (≥ 1280) | Margem da página |
| `--heroi-tamanho` | 44 px → 56 px (≥ 1280) | Valor do herói |
| `--lateral-a` / `--trilho-b` / `--lateral-c` | 232 / 88 / 248 px | Largura da navegação lateral |
| `--trilho-a` · `--painel-b` · `--leitura-c` · `--contexto-c` | 248 · 400 (440 ≥ 1440) · 640 · 340 px | Colunas de apoio |

## Pendências

- [A CONFIRMAR] Texto novo para a lista sem resultado por causa de filtro: "Nenhum lançamento com esses filtros." com a ação "Limpar filtros". Hoje existe só `lista.vazio`.
- [A CONFIRMAR] Dia clicável no calendário (B) e herói de 56 px no computador são acréscimos ao `docs/10`.
- Abaixo de 1024 px o protótipo só se aproxima do celular. O app mantém os componentes atuais.
- As fontes vêm do Google Fonts só no protótipo; o app continua com as fontes hospedadas por ele mesmo.
