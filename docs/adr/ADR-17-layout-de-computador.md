# ADR-17: Layout de computador com trilho lateral a partir de 1024 px

- **Status:** Aceito
- **Data:** 2026-12-18
- **Relacionados:** funcionalidade 9a (`docs/melhorias.md`, `docs/spec-layout-desktop.md`), RNF-16, RNF-17, RNF-14, `docs/10-design-system.md`, protótipos em `docs/design/desktop/`

## Contexto

O RNF-16 dizia "mobile first; desktop como adaptação secundária". No navegador do computador o app aparecia como a versão do celular esticada, com a barra inferior fixa, e editar muitos lançamentos exigia abrir um por um. O autor quis aproveitar a tela larga. Três protótipos foram feitos (A: duas colunas, B: trilho e painel de detalhe, C: coluna de leitura) e o autor escolheu a **B**.

## Decisão

1. **O celular continua sendo o ponto de partida.** Abaixo de 1024 px nada muda (barra inferior, coluna única). O RNF-16 passa a: *mobile first a partir de 360 px; a partir de 1024 px há layout de computador com trilho lateral e colunas*.
2. **Ponto de quebra único: 1024 px** (`PONTO_DE_QUEBRA_DESKTOP`, Tailwind `lg`).
3. **Uma só navegação no DOM por vez.** `AppShell` escolhe, por `matchMedia` (`useTelaLarga`), entre `BarraInferior` e `TrilhoLateral`. Esconder uma das duas por CSS deixaria dois marcos "Navegação principal" e os links duplicados nos testes.
4. **Trilho lateral (88 px, fixo à esquerda):** botão "Novo lançamento" e os mesmos destinos da barra (Mês, Lançamentos, Faturas, Mais). "Admin" só aparece para o papel `ADMIN`, e "Mais" não acende em `/mais/admin`.
5. **Sem cor nova nem sombra.** Só tokens de layout (margens da página 32 px a partir de 1024 e 40 px a partir de 1280; valor do herói 56 px a partir de 1280, na F2).
6. **Fatiamento:** F1 (esta decisão e o trilho) já entregue; F2 (Mês e Lançamentos em colunas, painel de detalhe e dia clicável no calendário) e as demais fatias vêm depois, cada uma com a sua revisão.

## Alternativas consideradas

- **A (duas colunas, barra expandida):** mais densa e base natural da tabela do 9b, mas dois layouts novos de uma vez.
- **C (coluna de leitura de 640 px):** menor esforço, mas não comporta a tabela do 9b.
- **Esconder a navegação por CSS (`hidden lg:flex`):** mais simples, porém duplica marcos e links para leitores de tela.

## Consequências

- Boas: a maior área útil vai para o conteúdo; o trilho reproduz a barra do celular, então os destinos são reconhecíveis nos dois aparelhos; o ajuste do RNF-16 fica registrado.
- Custos: o painel de edição da B concorre com a edição em célula do 9b (dois jeitos de editar), a decidir na F3; o dia clicável no calendário é comportamento novo e acréscimo ao `docs/10`; trocar a navegação por `matchMedia` exige viewport de celular nos testes (`test/setup.ts` usa 390×844).

## Evidência no código

`apps/web/src/lib/useTelaLarga.ts`, `apps/web/src/app/layout/{AppShell,TrilhoLateral}.tsx`, testes `TrilhoLateral.test.tsx`, `useTelaLarga.test.tsx` e `apps/web/e2e/layout-desktop.spec.ts` (CA-01 a CA-03).
