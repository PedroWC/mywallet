# Extrato — design system (contexto para o Superdesign)

## Produto

**Extrato** é um PWA pessoal de orçamento mensal que substitui uma planilha de extrato de cartão. Uso principal: celular (viewport 390x844), uma mão, sessões de poucos segundos. Usuário único por conta (família pequena: "Eu", "Ana", "Pai" como responsáveis de despesas). Interface 100% em pt-BR.

### Trabalhos a fazer (JTBD)
1. **Abrir o app e saber em 2 segundos quanto ainda pode gastar no mês.** (pergunta nº 1 da tela inicial)
2. Lançar uma despesa em segundos (botão "+" central → folha com teclado de valor).
3. Conferir a fatura do cartão contra os lançamentos.
4. Ver para onde foi o dinheiro (por cartão, por responsável, por categoria).

### Tela inicial (S-04, rota `/mes`) — dados disponíveis
- Competência (mês/ano) com navegação ‹ ›; configurações (engrenagem).
- `saldo` = receitas − despesas − aportes à reserva (RN-MES-04). É a resposta para "quanto ainda posso gastar".
- `receitas`, `despesas`, `fixos`, `variaveis`, `aportes`.
- `gastoPorDia` (média até hoje) e `projecao` (despesa projetada no fechamento), só no mês atual.
- Dias restantes no mês (derivado da data de hoje) → permite "R$ X por dia até o fim do mês".
- Comparação com o mês anterior (receitas, despesas, saldo: delta com sinal ▲▼).
- Avisos: "Fixos ainda não gerados" (ação: Gerar fixos), "N lançamentos sem categoria" (link).
- Reserva do mês: realizado × meta (ex.: R$ 650,00 de R$ 650,00).
- 50/30/20 **opcional**: grupos Necessidades / Desejos / Poupança e dívidas com consumo × limite e situação (Neutro, Atenção, Excedido). **Desligado = nenhuma menção na interface.**
- Totais por cartão (meio de pagamento), por responsável, por categoria — cada linha leva à lista filtrada.
- Ações: Ver lançamentos, Novo lançamento, Exportar CSV do mês.
- Estados: carregando (esqueleto), erro (tentar de novo), mês vazio ("Nenhum lançamento neste mês." + Novo lançamento).

### Dados de exemplo (fictícios, dezembro de 2026, hoje = 17/12)
Receitas R$ 6.500,00 · Despesas R$ 4.317,90 · Aportes R$ 650,00 · Saldo R$ 1.532,10 · Gasto por dia R$ 254,00 · Projeção R$ 7.874,00 · 14 dias restantes → R$ 109,43/dia.
Por cartão: Conta corrente R$ 2.434,73 · Nubank R$ 1.172,32 · Itaú crédito R$ 618,45 · Pix R$ 92,40.
Por responsável: Eu R$ 3.468,60 · Pai R$ 849,30 · A receber R$ 849,30.
Por categoria: Moradia R$ 1.850,00 · Mercado R$ 1.102,40 · Transporte R$ 512,80 · Lazer R$ 398,20 · Saúde R$ 290,00 · Sem categoria R$ 164,50.
Mês anterior (novembro de 2026): Receitas ▼ −R$ 1.200,00 · Despesas ▼ −R$ 126,06 · Saldo ▼ −R$ 1.073,94.

## Navegação (shell)
Barra inferior fixa: **Mês · Lançamentos · [ + ] · Faturas · Mais**. O "+" é o botão primário do app (novo lançamento). Sem header global: cada página tem seu cabeçalho. Coluna única, padding 16px.

## Estilo atual (linha de base — "boas práticas sem personalidade")
- Fonte do sistema (system-ui). Marca teal (#0f766e claro / #2dd4bf escuro), neutros slate, fundo #f8fafc.
- Todo bloco é um cartão branco rounded-xl com shadow-sm + ring slate-200; títulos de seção em caixa alta pequena.
- Cartão de saldo com gradiente teal-700→teal-900.
- Semânticas: receita = emerald, despesa/erro = red-700, atenção = amber-600, info = sky.

## Restrições não negociáveis (valem para qualquer direção visual)
- **Mobile 390x844**, alvo de toque ≥ 44px, barra inferior com safe-area.
- **WCAG 2.2 AA**: contraste de texto ≥ 4.5:1 (≥ 3:1 para texto grande e elementos gráficos); a cor nunca é o único indicador (situação sempre também em texto/ícone; deltas com sinal ▲▼ e "−").
- **Tema claro e escuro** (prefers-color-scheme).
- **Valores em BRL** no formato `R$ 1.532,10`, algarismos tabulares, sinal de menos tipográfico (U+2212).
- Textos em pt-BR, sentence case, sem jargão. Sem emojis na interface.
- Respeitar `prefers-reduced-motion`.
- Fontes web: no máximo 2 famílias, servidas via Google Fonts ou self-host, com fallback do sistema.
- Ícones: família única de traço 2px, 24x24 (mês, lista, fatura, mais, novo, check, alerta, chevron, voltar, seta-cima, seta-baixo, config, reserva, pessoas…).
- **Evitar**: cards todos iguais, gradientes decorativos, sombra cinza em tudo, excesso de elementos competindo.
