# Extractable components — Extrato

## Layout Components

## BarraInferior
- Source: `apps/web/src/app/layout/BarraInferior.tsx`
- Category: layout
- Description: Barra de navegação inferior fixa com 4 abas (Mês, Lançamentos, Faturas, Mais) e botão circular central "+" (novo lançamento) que sobressai da barra.
- Extractable props: activeItem (string, default: "mes"; valores: mes, lancamentos, faturas, mais)
- Hardcoded: ícones SVG (mes, lista, fatura, mais, novo), rótulos pt-BR, todas as classes

## CabecalhoMes
- Source: `apps/web/src/features/mes/PaginaMes.tsx` (linhas 114-140)
- Category: layout
- Description: Cabeçalho da tela inicial: ‹ mês/ano centralizado › e engrenagem de configurações.
- Extractable props: competencia (string, default: "Dezembro de 2026")
- Hardcoded: ícones voltar/chevron/config

## Basic Components

## CartaoSaldo
- Source: `apps/web/src/features/mes/CartaoSaldo.tsx`
- Category: basic
- Description: Cartão de destaque com saldo do mês, receitas/despesas, gasto por dia e projeção.
- Extractable props: saldo, receitas, despesas, gastoPorDia, projecao (string)

## ListaTotais
- Source: `apps/web/src/features/mes/ListaTotais.tsx`
- Category: basic
- Description: Cartão com título em caixa alta e linhas rótulo + minibarra proporcional + valor + chevron.
- Extractable props: titulo (string)

## Aviso
- Source: `apps/web/src/components/Aviso.tsx`
- Category: basic
- Description: Aviso com borda esquerda colorida + ícone; tons erro/sucesso/info.
- Extractable props: tom (string, default: "info")

## Botões
- Source: `apps/web/src/components/classes.ts`
- Category: basic
- Description: Primário (teal-700 sólido), secundário (borda slate-500), fantasma, perigo; min-h-11, rounded-lg.
