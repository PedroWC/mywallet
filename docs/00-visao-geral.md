# 00 — Visão geral

## 1. Contexto

O controle financeiro mensal vive na planilha `extrato_cartao.xlsx`, no Google Drive. Ela tem uma aba por mês (jan/2025 a dez/2026), com lançamentos de cartão, fixos, parcelas, receitas e totais no rodapé.

Problemas observados:

- Fixos e parcelas são recopiados a cada mês ("capacete 02/04", "parcela moto 15").
- A coluna "Proprietário" mistura quem gastou (Mãe, Pai, Ana) com o meio de pagamento (C6, PicPay, Mercado Pago, "S").
- As categorias mudaram com o tempo (livres, depois 50/30/20). Muitos itens ficam sem categoria ou com "?".
- A conferência com a fatura do cartão é manual (marca "pg" linha a linha).
- Reembolsos, estornos, cashback e "tirado da reserva" ficam em texto livre.
- Fórmulas de rodapé quebradas (`#REF!`, `#NAME?`) e datas gravadas como texto.
- Uso ruim no celular: abas largas e edição de célula.

## 2. Objetivo

Substituir a planilha por um app web mobile (PWA) com login, dados isolados por usuário e perfil administrador que controla quem entra.

Metas mensuráveis:

- Registrar um gasto em até 10 segundos e 4 toques.
- Conferir uma fatura em até 5 minutos.
- Zero recópia manual de fixos e parcelas.
- Fatura fechada sem diferença entre o total do PDF e o total lançado.

## 3. Escopo

**Dentro**

- Autenticação, convites e gestão de acesso.
- Cadastro manual de entradas e saídas.
- Meios de pagamento separados de responsáveis.
- Fixos (recorrências) e compras parceladas.
- Visão do mês, projeção e relatório anual.
- Conferência da fatura em PDF (valores e datas).
- Saldo a receber por responsável e acertos.
- Reserva e metas.
- Modo opcional 50/30/20.
- Importação única do histórico da planilha.

**Fora (por ora)**

- Integração bancária (Open Finance).
- Conferência de Pix e débito por extrato (previsto: OFX/CSV).
- Investimentos, múltiplas moedas, app nativo.
- Login para responsáveis.

## 4. Perfis

| Perfil | Descrição |
|---|---|
| Administrador (`ADMIN`) | Dono do sistema. Convida, bloqueia e exclui usuários. Também usa o app para as próprias finanças. Não vê dados financeiros de outros usuários. |
| Suporte (`SUPORTE`) | Atende contas comuns: vê contas e cobranças do serviço, bloqueia, desbloqueia e envia redefinição de senha. Não vê dados financeiros nem o link de redefinição. |
| Financeiro (`FINANCEIRO`) | Vê contas, cobranças do serviço e métricas e registra pagamento manual em contas comuns. Não vê dados financeiros de outros usuários. |
| Usuário (`USER`) | Convidado pelo administrador. Vê e altera só os próprios dados. |
| Responsável | Não é perfil de acesso. É um cadastro do usuário (Ana, Pai, Mãe) que indica de quem é o gasto. |

## 5. Glossário

| Termo | Definição |
|---|---|
| Lançamento | Registro de despesa, receita, estorno ou aporte à reserva. |
| Competência | Mês ao qual o lançamento pertence. Para crédito, é o mês da fatura. |
| Meio de pagamento | Como o valor saiu ou entrou: crédito C6, crédito PicPay, Pix, débito, dinheiro. |
| Responsável | Pessoa dona do gasto. O **titular** é o próprio usuário. |
| Titular | Responsável que representa o usuário. Existe por padrão e não é excluído. |
| Recorrência (fixo) | Modelo que gera um lançamento por mês (água, internet, assinaturas, reserva). |
| Parcelamento | Compra dividida em N parcelas, uma por competência. |
| Fatura | Cobrança mensal de um cartão de crédito, recebida em PDF. |
| Item de fatura | Linha extraída do PDF (data, descrição, valor, parcela). |
| Conferência | Casamento entre itens da fatura e lançamentos do app. |
| Reserva | Poupança mensal. Aportes aumentam o saldo e gastos "tirados da reserva" diminuem. |
| Modo 50/30/20 | Visão opcional que agrupa categorias em Necessidades, Desejos e Poupança/Dívidas. |
| Saldo a receber | Valor que um responsável não titular deve ao usuário. |
| Acerto | Pagamento entre usuário e responsável que abate o saldo a receber. |

## 6. Mapa planilha → app

| Planilha | App |
|---|---|
| Aba mensal (ex.: "Novembro26") | Competência `2026-11` |
| Linhas com "FIXO" | Recorrência que gera lançamentos |
| "capacete 02/04", "gta6 03/04" | Parcelamento com parcelas numeradas |
| Proprietário `C`, `C6`, `PicPay`, `Mercado Pago`, `S` | Meio de pagamento (mapeado na importação) |
| Proprietário `M`, `P`, `Ana`, `Mãe`, `Pai` | Responsável |
| Categoria "50% - Necessidades" etc. | Categoria com `grupo_orcamento` opcional |
| `isPg` = "pg" | `lancamento.conferido` |
| Valores negativos (salário, cashback, reembolso) | Tipo `RECEITA` ou `ESTORNO` com valor positivo |
| Obs. "Tirado da reserva" | `pago_com_reserva` |
| Rodapé "Cartão MEU / Mãe / Pai / Ana" | Totais por responsável e saldo a receber |
| Rodapé "Total fatura" | Total por meio de pagamento e tela de fatura |
| Rodapé "Gasto por dia" e "Projeção" | Indicadores da visão do mês |
| Aba "Resumo" | Relatório anual |
| Abas "PARAMETROS" e "BALANCO_ANUAL" | Metas mensais de reserva |
| Estabelecimento "?" | Lançamento sem categoria, listado em "Pendentes de classificação" |

## 7. Premissas

- **P-01** Um usuário usa a própria conta. Não há compartilhamento de dados entre contas.
- **P-02** Todos os cartões têm dia de fechamento e vencimento fixos.
- **P-03** A fatura chega em PDF com texto selecionável. PDF escaneado cai no fallback opcional com LLM.
- **P-04** Pix, débito e dinheiro não têm conferência automática no MVP.
- **P-05** Despesas de responsáveis não titulares ficam fora do saldo do mês e do 50/30/20, e entram no saldo a receber.
- **P-06** O envio de e-mail é opcional. Sem SMTP, o administrador copia o link do convite.
- **P-07** O banco é PostgreSQL (ADR-13; até a versão 1.0.0 era Oracle).
- **P-08** Hospedagem em Docker, em servidor próprio ou VPS.

## 8. Decisões tomadas

- **D-01** Responsáveis são cadastros sem login.
- **D-02** Meio de pagamento e responsável são campos independentes no lançamento.
- **D-03** 50/30/20 é opcional por usuário. Com o modo desligado, nenhuma tela o menciona.
- **D-04** O administrador não acessa dados financeiros de outros usuários.
- **D-05** Cadastro público não existe. O acesso nasce de convite.
- **D-06** O PDF da fatura é descartado após a extração. O app guarda só os itens.
- **D-07** Documentação em `.md` na pasta `` do repositório.
- **D-08** A interface segue o design system Pulso (`docs/10-design-system.md`): fontes Bricolage Grotesque e JetBrains Mono hospedadas no app, tema claro creme/violeta e escuro grafite/lima.
- **D-09** A competência da fatura de cartão segue a convenção do usuário: `INICIO_CICLO` (padrão; a fatura é do mês em que o ciclo começa) ou `FIM_CICLO` (do mês em que fecha). Antes só existia `FIM_CICLO`, que o uso real contradizia (fecha dia 2: 03/12 a 02/01 é "dezembro"). Migração 006.
- **D-10** O bloqueio de login deixa de travar a conta da vítima: as falhas de senha contam por par (e-mail, IP; em IPv6, o bloco /64) com atraso progressivo, e e-mail inexistente recebe a mesma resposta (M-06, T2-O1). Revoga o bloqueio automático **no login** da RN-USR-10 (regra nova: RN-USR-14 em `03`). Continuam o bloqueio de 15 min após 5 falhas na troca de senha e na exclusão da conta e o bloqueio manual do administrador.
- **D-11** O administrador passa a ver, de cada usuário, o plano, o status da assinatura e **contagens** de uso (por exemplo, quantos lançamentos no mês), para administrar cotas e cortesias (T2-O4, ADR-18). Continua sem ver valores, descrições, categorias, faturas ou relatórios. Emenda a D-04 e a RN-USR-08; o resto da D-04 segue valendo. Desde a T2-O8, vale também para `SUPORTE` e `FINANCEIRO` (D-14), e a contagem de lançamentos entra, só agregada, na métrica de ativação (RN-MET-01).
- **D-12** O cadastro público (T2-O6, ADR-19) só abre com proteção contra abuso, termos de uso e e-mail confiável: a API recusa o modo `aberto` sem chave do hCaptcha, SMTP configurado, versão vigente dos termos e plano padrão com limites, e recusa a lista de espera sem hCaptcha e termos. A mesma checagem vale depois de aberto: perdida uma condição, o modo efetivo recua. Emenda a RN-USR-01, que vale enquanto o modo for `fechado` (padrão).
- **D-13** (T2-O7, ADR-20) O plano pago só é vendido com preço definido, plano padrão com limites, chaves do gateway, SMTP, termos vigentes e dados do fornecedor. Quem já paga pode renovar o próprio plano com a venda desligada. O administrador vê as cobranças do serviço (plano, valor, meio e situação), que são do negócio, e continua sem ver as finanças da pessoa (emenda a D-04). Desde a T2-O8, `SUPORTE` e `FINANCEIRO` também veem essas cobranças, e `FINANCEIRO` registra pagamento manual (D-14). A exportação de dados nunca depende do plano.
- **D-14** (T2-O8, ADR-21) A administração tem três papéis, um por conta: `ADMIN` faz tudo, `SUPORTE` atende contas comuns e `FINANCEIRO` cuida de cobranças e métricas. Só o `ADMIN` age sobre conta administrativa e só ele vê o link de redefinição de senha. Nenhum papel vê as finanças de outra pessoa (D-04 mantida). Ativação é ter 5 lançamentos nos primeiros 7 dias.

## 9. Questões em aberto

| ID | Questão | Premissa até a resposta |
|---|---|---|
| Q-01 | Enviar uma fatura real de cada emissor (C6, PicPay, Mercado Pago). O PDF tem senha? | Parser genérico por regex, ajustado depois |
| Q-02 | Compra feita no dia do fechamento entra na fatura que fecha ou na seguinte? | Entra na que fecha (dia ≤ fechamento) |
| Q-03 | Gastos de terceiros ficam fora do saldo e do 50/30/20? | Sim, configurável |
| Q-04 | E-mail para convite e recuperação de senha: SMTP próprio ou serviço (Resend, SES)? | SMTP por variável de ambiente |
| Q-05 | Hospedagem e domínio do app. | Docker em servidor próprio |
| Q-06 | Dívidas com terceiros ("divida mae") ganham módulo próprio? | Despesa fixa com categoria "Dívidas" |
| Q-07 | Pode enviar o conteúdo da fatura à API da Anthropic no fallback? | Desligado por padrão |
| Q-08 | Nome definitivo do app. | "Extrato" |
