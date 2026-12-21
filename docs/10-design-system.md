# 10 — Design system "Pulso"

Status: **aprovado para implementação** (fusão das direções B e C, 17/12/2026). Referência visual: `docs/design/pulso-claro.html` e `docs/design/pulso-escuro.html` (abrem no navegador em 390x844; também estão no projeto do Superdesign "Extrato — Tela inicial (Mês)"). Decisão registrada como D-08 em `docs/00-visao-geral.md`.

A tela inicial responde em 2 segundos à pergunta **"quanto ainda posso gastar no mês?"**. O resto da interface segue os mesmos tokens e componentes.

## 1. Princípios

1. **Um número manda.** Cada tela tem um único elemento de maior peso. No Mês, é o valor disponível.
2. **Números em fonte monoespaçada**, sempre com algarismos tabulares. Textos e títulos usam uma fonte grotesca expressiva.
3. **A cor carrega significado, nunca sozinha.** Verde = dentro do limite, coral/laranja = acima/atenção, vermelho = erro. Sempre há texto, ícone ou forma junto.
4. **Poucas superfícies.** Seções se separam por espaço e linhas finas. Fundo de superfície só em grupos interativos (pendências, par reserva/comparação, seletor segmentado, listas de formulário). Sem sombra, exceto a barra inferior flutuante. Sem gradiente.
5. **Claro e escuro são personalidades diferentes, não inversões:** claro = creme e violeta (calor da direção C); escuro = grafite e lima (precisão da direção B).

## 2. Tokens

Os tokens são variáveis CSS em `apps/web/src/styles.css`. O Tailwind v4 os expõe por `@theme inline`, como utilitários `bg-fundo`, `text-texto-2`, `border-linha` etc. O tema segue `prefers-color-scheme`. **Componentes não usam a variante `dark:` para cor**: a troca acontece nas variáveis.

### 2.1 Cores

| Token | Uso | Claro | Escuro |
|---|---|---|---|
| `fundo` | Fundo da página | `#FBF8F3` | `#111214` |
| `superficie` | Grupos, folha, barra inferior, inputs | `#FFFFFF` | `#1B1D21` |
| `linha` | Linhas finas, trilho de barras, bordas decorativas | `#ECE6DA` | `#2A2D33` |
| `campo` | Borda de input, select, botão secundário (≥ 3:1) | `#8A8499` | `#6B6F77` |
| `texto` | Texto principal | `#23213A` | `#F2F2EE` |
| `texto-2` | Texto secundário, rótulos | `#6E6A80` | `#9A9DA3` |
| `marca` | Botão primário, "+", aba ativa, segmento ativo, barras de categoria, foco | `#5B4BDB` | `#C8F55A` |
| `sobre-marca` | Texto/ícone sobre `marca` | `#FFFFFF` | `#111214` |
| `link` | Links de texto | `#5B4BDB` | `#7CB7FF` |
| `heroi` | Número principal do Mês | `#23213A` | `#C8F55A` |
| `ok` | Preenchimento "dentro do limite" (tanque, barras) | `#2F9E77` | `#C8F55A` |
| `ok-texto` | Texto "dentro"/positivo | `#1F7A5A` | `#C8F55A` |
| `ok-suave` | Fundo de dia "dentro" no calendário | `#E3F2EA` | `rgba(200,245,90,0.12)` |
| `alerta` | Preenchimento "acima"/atenção | `#E0573E` | `#FF8A3D` |
| `alerta-texto` | Texto "acima"/atenção | `#C2412B` | `#FF8A3D` |
| `alerta-suave` | Fundo de dia "acima" no calendário | `#FDF0EC` | `rgba(255,138,61,0.14)` |
| `perigo` | Erro de formulário, ação destrutiva | `#B42318` | `#FF7A6E` |
| `sobre-perigo` | Texto sobre `perigo` | `#FFFFFF` | `#111214` |
| `destaque` | Contorno do dia de hoje no calendário | `#F5C451` | `#F2F2EE` |

O contraste já foi conferido: todo texto ≥ 4.5:1 sobre `fundo` e `superficie`, e `campo`, `marca` e `alerta` ≥ 3:1 como elementos gráficos.

### 2.2 Tipografia

| Papel | Família | Peso/tamanho |
|---|---|---|
| Texto, títulos, rótulos (`font-sans`) | **Bricolage Grotesque** (variável, `@fontsource-variable/bricolage-grotesque`) | corpo 16px/1.5; título de seção `text-xl font-bold`; título da página `text-lg font-semibold` |
| Valores, percentuais, contagens (`font-mono`) | **JetBrains Mono** (variável, `@fontsource-variable/jetbrains-mono`) | `tabular-nums`; herói 44px bold `leading-none tracking-tight` |

As fontes ficam hospedadas no próprio app (sem Google Fonts: funciona offline no PWA e não expõe o usuário a terceiros). Fallback: `system-ui` e `ui-monospace`. Valores negativos usam o sinal de menos U+2212 (`−`).

### 2.3 Forma e espaço

- Raios: `rounded-lg` (8px) em botão compacto, dia do calendário e segmento; `rounded-2xl` (16px) em grupo/superfície; `rounded-[22px]` na barra inferior; `rounded-full` em botão-pílula e trilhos.
- Espaço: página `px-4`; entre seções `mt-8`; dentro do herói `mt-5`/`mt-6`; linhas de lista `min-h-[52px]` a `min-h-[60px]`.
- Alvo de toque ≥ 44px. Foco: `outline 2px var(--marca)`, offset 2px.
- Única sombra: barra inferior, `0 8px 24px -12px rgba(17,18,20,0.35)`.

## 3. Componentes base (`apps/web/src/components/`)

São apresentacionais: recebem dados prontos por props e não chamam API nem hooks de dados.

| Componente | Papel |
|---|---|
| `Valor` | Valor em BRL em `font-mono tabular-nums`, com sinal U+2212, tom opcional (`ok`, `alerta`, `neutro`) e tamanho `heroi` |
| `TanqueDeDias` | Fileira de N segmentos iguais (um por dia restante), decorativa |
| `BarraProporcao` | Trilho fino com partes coloridas proporcionais (ritmo, categoria, 50/30/20), decorativa |
| `CalendarioMes` | Grade 7 colunas D S T Q Q S S; cada dia com situação (`dentro`, `acima`, `sem-gasto`, `futuro`), hoje contornado; situação também em texto para leitor de tela |
| `Segmentado` | Seletor segmentado acessível (padrão ARIA tabs, setas do teclado) |
| `Secao` | Seção com `h2` `text-xl font-bold`, etiqueta opcional e ação à direita |
| `Etiqueta` | Pílula pequena com borda (`Opcional`) |
| `Icone` | Família única, traço 2px; ganha ícones novos (ver plano) |
| `Folha` | Diálogo em portal: foco preso, fundo inerte, `Escape` fecha e devolve o foco, rodapé fixo; centralizado a partir de 1024 px (T2-O5) |
| `LinhaDeLista`, `GrupoDeLista` | Linha de 52 px ou mais, toda clicável, com ícone ou inicial; grupo em superfície única |
| `CabecalhoSubpagina` | "‹ destino" e modo discreto na mesma linha, com o `h1` abaixo |
| `SeletorDeOpcoes`, `Interruptor`, `SeletorDeMes`, `CampoArquivo` | Escolha de um toque (radiogroup), interruptor (switch), mês com anterior e próximo, e arquivo em pt-BR |
| `classes.ts` | `BOTAO_PRIMARIO`, `BOTAO_SECUNDARIO`, `BOTAO_FANTASMA`, `BOTAO_PERIGO`, `LINK`, `CLASSE_SELECT`, `CLASSE_CAMPO`, `SUPERFICIE` sobre os tokens |

## 4. Shell

- Barra inferior **flutuante**: `fixed inset-x-3 bottom-3`, `bg-superficie border-linha rounded-[22px]`, sombra única. Itens: Mês, Lançamentos, "+" (quadrado arredondado 56px `bg-marca`), Faturas, Mais. Aba ativa em `text-marca font-semibold`. Respeita `env(safe-area-inset-bottom)`.
- O conteúdo reserva `pb-36` para nunca ficar escondido atrás da barra. `scroll-padding-bottom: 9rem`.

## 5. Tela Mês (S-04), de cima para baixo

1. Cabeçalho: ‹ mês por extenso › e engrenagem.
2. **Herói**, conforme o período (regras em `docs/03`, RN-MES-07):
   - mês atual com saldo > 0: "Em {mês} você ainda pode gastar" + valor (`heroi`);
   - mês atual com saldo ≤ 0: "Em {mês} você passou do orçamento em" + valor absoluto em `alerta-texto`;
   - mês passado: "Em {mês} sobraram" ou "Em {mês} faltaram" + valor absoluto;
   - mês futuro: "Previsto para {mês}" + saldo.
3. **Tanque de dias** (só no mês atual com saldo > 0): "{n} dias restantes, contando hoje" e "{R$ por dia} por dia".
4. **Barra de ritmo** (só no mês atual com gasto por dia): "Ritmo atual {R$}/dia" e, quando acima do disponível por dia, "Acima do limite" com ícone.
5. **Leitura do mês** em uma frase: uso da renda × mês decorrido e projeção comparada à receita.
6. **Pendências** (grupo único): fixos não gerados (Gerar) e lançamentos sem categoria (Classificar). Some quando não há pendência.
7. **Calendário do mês** com o limite diário de referência (RN-MES-08).
8. **Par assimétrico**: Reserva do mês (link) | comparação com o mês anterior (despesas em destaque; receitas e saldo em linha menor).
9. **Para onde foi**: categorias com ícone, barra proporcional e valor; link "Ver lançamentos".
10. **Segmentado** Por cartão | Por responsável (com a linha "A receber" quando houver).
11. **50/30/20** com etiqueta "Opcional", só com o modo ligado (D-03).
12. Ação discreta "Exportar CSV do mês" (RF-REL-02).

Estados: o esqueleto de carregamento tem o formato do herói; o mês vazio orienta ("Nada lançado em {mês} ainda. Comece pela sua renda: assim o app calcula quanto dá para gastar por dia.") e oferece "Novo lançamento"; o erro mantém "Tentar de novo".

## 6. Regras de migração das demais telas

| Antes | Depois |
|---|---|
| `bg-slate-50 dark:bg-slate-950` | `bg-fundo` |
| `bg-white dark:bg-slate-900`, `CARTAO` | `bg-superficie rounded-2xl` (sem sombra e sem ring) ou só espaço + `border-linha` |
| `text-slate-900 dark:text-slate-100` | `text-texto` |
| `text-slate-500…700 dark:text-slate-300/400` | `text-texto-2` |
| `border/ring/divide-slate-100…300 dark:…800` | `border-linha` / `divide-linha` |
| `border-slate-400/500` em campo | `border-campo` |
| `marca-*`, `text-marca-800 dark:text-marca-300` | `bg-marca text-sobre-marca` / `text-link` |
| `emerald-*` | `ok`, `ok-texto`, `ok-suave` |
| `amber-*` | `alerta`, `alerta-texto`, `alerta-suave` |
| `red-*`, `rose-*` (erro, destrutivo) | `perigo`, `sobre-perigo` |
| `sky-*` (info) | `texto-2` + ícone `info` em superfície `bg-superficie` |
| `shadow-*` | remover (exceto barra inferior) |
| valor monetário em texto | `<Valor centavos={…} />` |
| título de seção em caixa alta `text-sm uppercase tracking-wide` | `<Secao titulo="…">` (`text-xl font-bold`, sentence case) |

Concluída a migração, `apps/web/src` não tem mais `slate-`, `marca-<n>`, `emerald-`, `amber-`, `red-`, `rose-`, `sky-` nem `dark:` de cor.
