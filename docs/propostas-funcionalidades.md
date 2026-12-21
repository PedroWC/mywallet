# Propostas de novas funcionalidades

**Status:** proposta para o dono do produto decidir (2026-12-20). Nada aqui está aprovado, planejado ou em onda. Este documento **não** altera `melhorias.md`; o que for escolhido entra lá pela skill `abrir-onda` (ou `nova-temporada`), com spec, D-/ADR e critérios definitivos.

**Base da análise:** `docs/00` a `docs/08`, `docs/melhorias.md` (estado atual: T2-O5, redesign das telas, em andamento; a abertura T2-O6 aguarda), `docs/melhorias-implementadas.md`, `CHANGELOG.md` (até a 2.2.0), o esquema em `db/migrations/` (001 a 011) e o código em `apps/api/src/modules/*/application` e `apps/web/src/features`.

## Sumário

| # | Proposta | Categoria | Esforço | Prioridade |
|---|---|---|---|---|
| PF-01 | Primeiros passos guiados | Experiência e ativação | M | **Agora** |
| PF-02 | Lançamentos favoritos (um toque) | Experiência mobile | P | **Agora** |
| PF-03 | Classificar em grupo e lembrar a categoria | Automação | P a M | **Agora** |
| PF-04 | Agenda de vencimentos e "melhor cartão hoje" | Alertas e lembretes | P a M | **Agora** |
| PF-05 | Caixa: saldo em conta e "vai faltar no vencimento?" | Planejamento | G | Próximo |
| PF-06 | Fixos não mensais e provisão (IPVA, IPTU, seguro) | Planejamento | M | Próximo |
| PF-07 | Simulador "Posso comprar?" | Planejamento | M | Próximo |
| PF-08 | Central de avisos | Alertas e insights | M | Próximo |
| PF-09 | Revisão do mês e retrospectiva do ano | Análise e hábito | M | Próximo |
| PF-10 | Indicadores de saúde financeira, com explicação | Educação financeira | P a M | Depois |
| PF-11 | Cobrar o responsável: Pix copia-e-cola (A) e extrato por link (B) | Compartilhamento | A: P · B: M | A: **Agora** · B: Próximo |
| PF-12 | Fixos e parcelas divididos | Compartilhamento | M a G | Próximo |
| PF-13 | Importar histórico de outros apps e bancos (CSV) | Importação | M a G | Próximo |
| PF-14 | Colar notificação do banco, atalhos e "compartilhar com o Extrato" | Mobile e automação | M | Depois |
| PF-15 | Relatório de despesas dedutíveis do IR | Relatórios e exportação | P a M | **Agora** (janela sazonal) |

As três apostas, a matriz de priorização e a sugestão de ondas estão no fim do documento.

---

## 1. Como li o produto

**O que o Extrato já faz bem** (não repito): lançamento rápido com sugestão, offline e idempotência; competência do cartão com convenção configurável (D-09); fixos e parcelas sem recópia; Mês com disponível por dia, calendário e comparação; conferência de fatura por PDF; a receber com divisão (#10) e acertos; reserva com meta; etiquetas (#8); anual com matriz de categorias (#3); projeção dos próximos meses (#2); sugestão de virar fixo e aviso de aumento (#5); veículo; planos e cotas (T2-O4); modo discreto (#4).

**Lacunas que o próprio código revela:**

1. **O `dia_vencimento` do cartão só aparece no cadastro.** Nenhuma tela usa a data em que a fatura vence. O app pensa em competência; a ansiedade real do usuário é o caixa no dia do vencimento.
2. **Recorrência só é mensal** (`recorrencia.dia_mes`, sem periodicidade). IPVA, IPTU, seguro, matrícula e anuidade viram surpresa no mês em que caem.
3. **Pendentes de classificação é item a item** (`PaginaPendentes.tsx`): sete compras no Comper exigem sete escolhas, e a categoria não é lembrada para lançamentos que nascem sem ela (importação, item da fatura, agente).
4. **O onboarding cria só o mínimo** (RF-CAD-05: titular, "Conta própria" e categorias). Com o cadastro público da T2-O6, quem chega sem a planilha do autor não sabe configurar fechamento, vencimento e convenção, e o disponível por dia sai errado sem a renda.
5. **Encargos e anuidade da fatura são classificados e guardados** (`fatura_item.categoria` = `ENCARGO`/`ANUIDADE`), mas nunca somados para o usuário.
6. **O manifest do PWA não tem `shortcuts` nem `share_target`** (`apps/web/vite.config.ts`).

**Restrições respeitadas em todas as propostas:** isolamento por `usuario_id` vindo do token e 404 igual para recurso alheio (RN-ISO); admin sem dado financeiro (D-04, com a emenda D-11 só para contagens); dinheiro em centavos inteiros (ADR-03), inclusive razões, que ficam em pontos-base inteiros; PDF só em memória (D-06); SQL com bind e sem ORM (ADR-02); 50/30/20 sem nenhuma menção quando desligado (D-03); sem IA e sem WhatsApp/Telegram (decisão do autor de 2026-12-18); toda classe de caso de uso nova declara a relação com a cota (RN-PLA-03); toda tabela nova entra na exportação (RF-CFG-02) e na exclusão em cascata (RN-USR-12); valores novos respeitam o modo discreto.

**Como medir sem ferir a D-04.** As métricas abaixo são **contagens agregadas** (quantas contas usaram, quantas vezes), no mesmo espírito da D-11 e do item D3 da T2-O8. Nenhuma métrica proposta lê valor, descrição ou categoria de outro usuário. Onde a métrica exige um contador novo, isso está dito.

## 2. Personas usadas nos cenários

- **O autor**: três cartões (C6, PicPay, Mercado Pago), paga coisas para Mãe, Pai e Ana, confere a fatura todo mês, usa o app no celular entre um compromisso e outro.
- **Júlia, 29, nova usuária** (chega pelo cadastro público da T2-O6): usava o Mobills e uma planilha; tem dois cartões e não sabe o que é "convenção da competência".
- **Marcos, 41**: paga IPVA, IPTU, seguro do carro e matrícula da filha; todo começo de ano "o dinheiro some".
- **Dona Lúcia, 67** (responsável, sem login, D-01): compra no cartão do filho e devolve por Pix quando ele avisa.

---

## 3. Propostas

### PF-01 · Primeiros passos guiados

**Categoria:** experiência e ativação · **Esforço:** M · **Prioridade:** Agora

**Problema.** Júlia cria a conta pelo cadastro público, cai no Mês vazio e vê "Comece pela sua renda". Ela cadastra um cartão sem saber o dia de fechamento, lança três compras e o disponível por dia não faz sentido, porque não há receita nem fixos. Na segunda semana ela não volta. Hoje o app foi desenhado para quem já tinha a planilha.

**Como funciona.**
1. No primeiro acesso (conta sem lançamentos e sem passo concluído), o app abre "Primeiros passos" em 4 telas curtas, todas puláveis:
   - **Renda:** "Quanto entra por mês e em que dia?" → cria um fixo de receita.
   - **Cartões:** nome, dia de fechamento e de vencimento, com ajuda "Onde acho isso na fatura" e um exemplo concreto da convenção ("compra em 05/12 vai para a fatura de dezembro"), já com `INICIO_CICLO` (D-09).
   - **Contas fixas:** lista de marcar (aluguel, condomínio, luz, água, internet, celular, streaming, academia), cada uma com valor e dia; água e luz já marcadas como valor variável (RF-REC-03).
   - **Quem mais usa seu cartão?** (responsáveis; pulável, com explicação do "a receber").
2. Ao terminar, o Mês já mostra o disponível por dia e um cartão "Próximo passo: lance o gasto de hoje".
3. O progresso fica no servidor (para retomar em outro aparelho) e pode ser reaberto em Configurações.

**Valor e métrica.** Ativação do cadastro público. Métrica: % de contas novas com ≥ 5 lançamentos e ≥ 1 cartão com fechamento nos primeiros 7 dias (contagem agregada, D-11); meta inicial de 50%. Secundária: % que conclui os 4 passos.

**Onde mexe.** API: `registry` (`garantir-onboarding`, novo `concluir-passo-onboarding`), `ledger` (`criar-recorrencia` reaproveitado). Web: rota nova `/primeiros-passos`, Mês (cartão de próximo passo), Configurações. Migração pequena: `parametro_usuario.onboarding_passos` (jsonb ou smallint de bits) ou tabela própria.

**Dependências e riscos.** Depende do A1 (cadastro público) para ter público, mas vale já para convites. Os fixos criados contam na cota `recorrencias` (RN-PLA-02): a tela precisa tratar `COTA_EXCEDIDA` no plano `GRATUITO`. Risco de virar formulário longo: cada tela com no máximo 4 campos e "Pular".

**Privacidade e LGPD.** Coleta só o que já é coletado; nada novo.

**Critérios de aceitação (resumo).**
- **PF01-CA-01** · Dado uma conta nova sem lançamentos, quando ela entra pela primeira vez, então vê "Primeiros passos" e pode pular cada passo.
- **PF01-CA-02** · Dado que informei renda de R$ 4.000,00 no dia 5, quando concluo, então existe um fixo de receita de 400000 centavos com `dia_mes` 5 e o Mês mostra o disponível por dia.
- **PF01-CA-03** · Dado um cartão de crédito sem dia de fechamento, quando tento avançar, então o campo mostra o erro ligado a ele (RN-CAD-02) e nada é gravado.
- **PF01-CA-04** · Dado o plano com limite de 3 fixos, quando marco 5 contas fixas, então o app grava 3, explica o limite e oferece "Meu plano", sem perder o que foi digitado.
- **PF01-CA-05** · Dado que concluí os passos num aparelho, quando entro em outro, então o assistente não reaparece.

**Por que Agora.** A T2-O6 está abrindo a porta; a T2-O7 vai cobrar. Sem ativação, a abertura e a cobrança medem só o abandono. É a proposta de maior impacto por esforço para o momento do produto.

---

### PF-02 · Lançamentos favoritos (um toque)

**Categoria:** experiência mobile · **Esforço:** P · **Prioridade:** Agora

**Problema.** O autor lança "Uber", "Padaria" e "Comper" várias vezes por semana. Mesmo com o autocompletar, são: abrir a folha, digitar o valor, digitar parte do nome, tocar a sugestão, salvar. A meta da visão geral é 10 s e 4 toques (RNF-15); nos repetidos dá para fazer em 2.

**Como funciona.**
1. Ao abrir a folha de lançamento, aparece uma faixa com até 6 favoritos: os pares (estabelecimento, meio, responsável, categoria) mais frequentes dos últimos 90 dias, mais os fixados pelo usuário.
2. Tocar um favorito preenche tudo; se o valor é estável (mesma quantia em ≥ 70% das vezes), vem preenchido e o foco vai para "Salvar"; senão, o foco vai para o valor.
3. Toque longo: "Fixar" ou "Esconder".
4. Funciona offline: a lista vai junto com os cadastros já guardados no IndexedDB pela fila offline (ADR-14).

**Valor e métrica.** Menos toques no lançamento mais comum. Métrica: % de lançamentos criados a partir de favorito (contador agregado novo, sem valor) e tempo mediano entre abrir a folha e salvar (medido no cliente, só em agregado).

**Onde mexe.** API: `ledger`, consulta nova `GET /lancamentos/frequentes` (parecida com `sugerir-estabelecimentos`, com o cuidado da M-11 sobre `ROW_NUMBER`). Web: `FolhaLancamento`, `ChipsSugestao`, fila offline. Migração só se houver "fixar" no servidor (`lancamento_favorito`); a primeira versão pode guardar fixados no aparelho.

**Dependências e riscos.** Nenhuma dependência. Risco de poluir a folha: a faixa rola na horizontal e some se não houver histórico.

**Privacidade e LGPD.** Deriva de dados já existentes do próprio usuário.

**Critérios de aceitação (resumo).**
- **PF02-CA-01** · Dado 5 lançamentos "Uber · C6 · Eu · Transporte" nos últimos 90 dias, quando abro a folha, então "Uber" aparece entre os favoritos.
- **PF02-CA-02** · Dado um favorito com valor estável de R$ 18,00, quando toco nele e em "Salvar", então o lançamento é criado com 1800 centavos e a competência calculada pela RN-LAN-03.
- **PF02-CA-03** · Dado um meio ou categoria do favorito que foi inativado, quando abro a folha, então o favorito não aparece (RN-CAD-05).
- **PF02-CA-04** · Dado o aparelho sem rede, quando toco um favorito e salvo, então o lançamento entra na fila offline com chave de idempotência.
- **PF02-CA-05** · Dado outro usuário com histórico, quando consulto os favoritos, então nada dele aparece (isolamento).

**Por que Agora.** Custo baixo, uso diário, reforça a promessa central do app.

---

### PF-03 · Classificar em grupo e lembrar a categoria

**Categoria:** automação · **Esforço:** P a M · **Prioridade:** Agora

**Problema.** Depois de conferir a fatura e "Criar lançamento" em 12 itens só na fatura, o autor tem 12 pendentes de classificação, 7 deles do Comper. Ele escolhe "Mercado" sete vezes, e no mês seguinte faz tudo de novo, porque a categoria só é sugerida na folha (RF-LAN-05), não nos lançamentos que nascem de outro caminho (item da fatura, importação, agente, fixo sem categoria).

**Como funciona.**
1. "Pendentes de classificação" passa a agrupar por estabelecimento normalizado (RN-LAN-11): "Comper · 7 lançamentos · R$ 812,40".
2. Escolher a categoria do grupo aplica a todos (reusa `editar-em-lote`), com caixa marcada por padrão: "Usar Mercado para Comper daqui em diante".
3. Com a caixa marcada, grava uma **regra exata** (estabelecimento normalizado → categoria). Todo lançamento de despesa ou estorno que chegar **sem** categoria e com esse estabelecimento recebe a categoria da regra. Categoria informada explicitamente sempre vence.
4. As regras ficam listadas em Cadastros → Categorias ("Lembradas"), com remover.

**Sobreposição.** "Regras de classificação por padrão de texto" está em "Sugestões não escolhidas" de `melhorias.md`. Esta proposta é deliberadamente menor: igualdade exata do estabelecimento normalizado, criada só por ação explícita do usuário, sem regex nem curinga. Se o autor preferir manter fora, a parte 1 e 2 (agrupar) já entrega metade do valor sem migração.

**Valor e métrica.** Menos pendentes e análises mais confiáveis (#3, PF-08, PF-10 dependem de categoria). Métrica: mediana de pendentes por conta no dia 5 de cada mês (contagem agregada) e % de lançamentos categorizados por regra.

**Onde mexe.** API: `ledger` (`criar-lancamento`, `importacao-lancamentos`, `resolver-item` do `statement` ao criar pelo item, `editar-em-lote`), `registry` (CRUD de regra). Web: `PaginaPendentes`, Cadastros. Migração: `regra_categoria (usuario_id, estabelecimento_normalizado, categoria_id)` com FK composta para a categoria do mesmo usuário (RN-ISO-02) e unicidade por `(usuario_id, estabelecimento_normalizado)`.

**Dependências e riscos.** Declarar a relação com a cota (RN-PLA-03). Regra apontando para categoria inativada deixa de aplicar (não falha a criação). Risco de regra errada propagar: só aplica a lançamento **novo** sem categoria, nunca reclassifica o passado.

**Privacidade e LGPD.** Tabela nova entra na exportação e na exclusão em cascata.

**Critérios de aceitação (resumo).**
- **PF03-CA-01** · Dado 7 pendentes "Comper" e 2 "Drogasil", quando abro Pendentes, então vejo 2 grupos com quantidade e total.
- **PF03-CA-02** · Dado o grupo "Comper", quando escolho "Mercado" com "daqui em diante" marcado, então os 7 ficam com Mercado e existe uma regra Comper → Mercado.
- **PF03-CA-03** · Dado a regra, quando crio um lançamento a partir de um item "COMPER" só na fatura, então ele nasce com Mercado e não aparece em Pendentes.
- **PF03-CA-04** · Dado a regra, quando lanço "Comper" escolhendo "Casa", então a categoria é Casa (a explícita vence).
- **PF03-CA-05** · Dado uma regra com categoria de outro usuário no corpo, quando gravo, então recebo 404 igual ao inexistente.
- **PF03-CA-06** · Dado uma receita "Comper", quando ela é criada, então a regra não se aplica (RN-LAN-12: receita sem categoria).

**Por que Agora.** Resolve uma dor que vem desde a planilha ("?" na categoria) e melhora todas as análises que vierem depois.

---

### PF-04 · Agenda de vencimentos e "melhor cartão hoje"

**Categoria:** alertas e lembretes · **Esforço:** P a M · **Prioridade:** Agora

**Problema.** O autor sabe quanto vai gastar na competência, mas não vê **quando** cada fatura vence nem qual cartão dá mais prazo para uma compra hoje. O `dia_vencimento` é cadastrado e nunca mostrado. Marcos esquece o boleto do seguro porque o app não tem uma lista do que vence na semana.

**Como funciona.**
1. **Agenda** (Mais → Agenda, e um resumo "Vence nos próximos 7 dias" no Mês): lista cronológica dos próximos 30 dias com vencimento de cada fatura (valor da fatura prevista, RN-MES-06), fixos pelo `dia_mes` (com "a confirmar" quando variável), parcelas e a meta da reserva.
2. **Melhor cartão hoje:** para cada cartão de crédito ativo, o app calcula em que fatura uma compra de hoje cai e em que dia ela vence, e destaca o de maior prazo: em 03/12, "C6: fatura de dezembro, vence 10/01 (38 dias)". Aparece na Agenda e, discreto, na folha de lançamento quando o meio é crédito.
3. **Levar para a agenda do celular:** botão "Adicionar ao calendário" gera um arquivo `.ics` **no aparelho**, com os vencimentos dos próximos 12 meses e alarme na véspera. Por padrão **sem valores** no título ("Vencimento fatura C6"); valores só se o usuário marcar.

**Regra nova (a escrever como RN-).** Data de vencimento da fatura de uma competência = primeiro `dia_vencimento` posterior à data de fechamento do ciclo daquela competência, segundo a convenção do usuário (RN-LAN-03, D-09); dia inexistente no mês vale o último dia.

**Sobreposição.** A funcionalidade 4 do backlog (lembretes por e-mail ou Web Push) é o **canal**; esta proposta é o **conteúdo** e um canal sem infraestrutura (o calendário do próprio celular). Elas se somam: quando a funcionalidade 4 vier, ela entrega os itens desta agenda.

**Valor e métrica.** Nenhuma fatura esquecida e compras grandes no cartão certo. Métrica: contas que abrem a Agenda ao menos 2 vezes por mês; downloads de `.ics` (contadores agregados).

**Onde mexe.** API: `budget` (consulta `GET /agenda?dias=30`), função pura de vencimento no `packages/shared` junto de `competencia.ts` (o cliente usa a mesma para o "melhor cartão" offline). Web: rota nova, cartão no Mês, aviso na `FolhaLancamento`. Sem migração.

**Dependências e riscos.** A regra de vencimento precisa de testes de propriedade (meses curtos, fechamento no dia 31, vencimento antes do fechamento). Risco: cartão cadastrado com dias errados gera agenda errada; a tela mostra de onde vem cada data ("pelo cadastro do cartão").

**Privacidade e LGPD.** O `.ics` é gerado no aparelho e não passa pelo servidor; sem valores por padrão, porque calendários costumam sincronizar com nuvens de terceiros.

**Critérios de aceitação (resumo).**
- **PF04-CA-01** · Dado o C6 com fechamento dia 2, vencimento dia 10 e convenção `INICIO_CICLO`, quando consulto em 20/12/2026, então a fatura de dezembro aparece com vencimento em 10/01/2027 e o valor da fatura prevista.
- **PF04-CA-02** · Dado C6 (fecha 2, vence 10) e PicPay (fecha 25, vence 5), quando consulto o melhor cartão em 03/12, então o C6 é o destacado e mostra o número de dias até o vencimento.
- **PF04-CA-03** · Dado vencimento no dia 31, quando o mês tem 30 dias, então a data é o dia 30.
- **PF04-CA-04** · Dado que gero o `.ics` sem marcar "incluir valores", quando abro o arquivo, então nenhum evento contém "R$".
- **PF04-CA-05** · Dado nenhum cartão de crédito, quando abro a Agenda, então vejo só fixos e parcelas e uma explicação de como cadastrar um cartão (estado vazio).

**Por que Agora.** Usa dado que já existe, sem migração, e é o primeiro passo natural do PF-05.

---

### PF-05 · Caixa: saldo em conta e "vai faltar no vencimento?"

**Categoria:** planejamento · **Esforço:** G · **Prioridade:** Próximo (aposta)

**Problema.** O Mês diz quanto sobra na **competência**, mas o que tira o sono é o **caixa**: "no dia 10 vence a fatura do C6 de R$ 2.803,73; meu salário cai dia 5 e o aluguel sai dia 8; vai dar?". Hoje o autor faz essa conta de cabeça. A planilha também não fazia, e o app tem todos os dados para isso, menos o saldo atual da conta.

**Como funciona.**
1. Em Mais → Caixa, o usuário informa **quanto tem hoje** na conta (uma cifra total, ou por conta própria numa segunda fatia). O app guarda o valor e a data do registro.
2. O app projeta o saldo dia a dia até 60 dias: soma receitas fixas nos seus dias, subtrai fixos e lançamentos já agendados em Pix/débito, e subtrai cada fatura de cartão **no dia do vencimento** (pela regra do PF-04), pelo valor previsto.
3. Mostra uma linha do tempo simples e o **ponto mais baixo**: "Menor saldo previsto: R$ 312,00 em 10/01. Depois do salário, volta a R$ 4.100,00." Se ficar negativo: "Vai faltar R$ 480,00 em 10/01" (texto e ícone, nunca só cor).
4. "Atualizar saldo" é um toque; a tela avisa quando o saldo informado tem mais de 7 dias ("projeção menos confiável").
5. Fatia 2 (opcional): marcar fatura como "paga" e escolher de qual conta sai, para que a projeção pare de contá-la.

**Valor e métrica.** Antecipar o aperto de caixa e evitar cheque especial ou rotativo, que custam caro. É um diferencial claro sobre a planilha e sobre apps que só mostram categoria. Métrica: contas com saldo atualizado ≥ 2 vezes por mês; recorrência de uso da tela; pesquisa curta com o beta ("a projeção acertou?").

**Onde mexe.** API: `budget` (`consultar-caixa`, `registrar-saldo`), leitura de `ledger` (fixos, lançamentos futuros) e da fatura prevista. Web: rota nova e cartão no Mês ("Menor saldo previsto"). Migração: `saldo_informado (usuario_id, valor numeric(14,2), data, criado_em)`; na fatia 2, `meio_pagamento.conta_pagamento_id` opcional e estado "paga" por competência.

**Dependências e riscos.** Depende da regra de vencimento do PF-04. Risco de falsa precisão: a tela diz "estimativa", como a projeção #2, e usa o último valor do fixo variável. Pix e débito avulsos futuros raramente são lançados antes; a projeção cobre fixos e faturas, e isso fica explícito. Não é Open Finance (fora do escopo): o saldo é digitado.

**Privacidade e LGPD.** Saldo bancário é dado financeiro novo: entra na exportação, na exclusão em cascata, no modo discreto e nunca em log (RNF-11). Admin não vê (D-04).

**Critérios de aceitação (resumo).**
- **PF05-CA-01** · Dado saldo informado de R$ 1.000,00 em 20/12, receita fixa de R$ 4.000,00 no dia 5 e fatura do C6 prevista em R$ 2.803,73 com vencimento em 10/01, quando consulto o caixa, então o saldo previsto em 10/01 é 219627 centavos.
- **PF05-CA-02** · Dado que a projeção fica negativa em algum dia, quando abro o Mês, então vejo "Vai faltar R$ X em DD/MM" com ícone e texto.
- **PF05-CA-03** · Dado saldo informado há 10 dias, quando abro o caixa, então vejo o aviso de projeção desatualizada e o botão "Atualizar saldo".
- **PF05-CA-04** · Dado nenhum saldo informado, quando abro o caixa, então vejo o estado vazio explicando o que a tela faz, sem projeção.
- **PF05-CA-05** · Dado outro usuário, quando chamo `GET /caixa`, então só vejo o meu saldo; e o ADMIN não acessa o saldo de ninguém.
- **PF05-CA-06** · Dado o modo discreto ligado, quando abro a tela, então todos os valores aparecem como "R$ •••".

**Por que Próximo.** É a maior aposta de valor, mas tem regra nova, migração e risco de interpretação; entra depois do PF-04, que valida a regra de vencimento com custo baixo.

---

### PF-06 · Fixos não mensais e provisão (IPVA, IPTU, seguro, matrícula)

**Categoria:** planejamento · **Esforço:** M · **Prioridade:** Próximo

**Problema.** Marcos paga IPVA em março, IPTU em fevereiro, seguro do carro em agosto e matrícula em janeiro. Como o fixo só existe por mês, ele lança à mão quando cai, e nesses meses o disponível por dia despenca. A planilha tinha "BALANCO_ANUAL" justamente para isso.

**Como funciona.**
1. O fixo ganha **periodicidade**: mensal (padrão), bimestral, trimestral, semestral ou anual, com o mês de referência.
2. A geração do mês (RN-REC-01) só cria o lançamento nas competências da periodicidade; a projeção dos próximos meses (#2) e a agenda (PF-04) passam a mostrar esses picos.
3. **Provisão:** o Mês mostra "Para as contas anuais, separe R$ 420,00 por mês" (soma de cada anual ÷ 12, com resto em centavos distribuído) e, num toque, cria ou ajusta a meta da reserva com esse valor (RN-RES-06). A provisão é informativa: não cria lançamento sozinha.
4. A sugestão de virar fixo (#5) aprende a detectar anuais: mesmo estabelecimento em 2 anos seguidos, no mesmo mês, valor parecido.

**Valor e métrica.** Fim do "janeiro que some". Métrica: contas com ao menos 1 fixo não mensal; queda de meses com saldo negativo nas contas que usam (agregado, por conta, sem valor).

**Onde mexe.** API: `ledger` (`criar-recorrencia`, `atualizar-recorrencia`, `gerar-fixos`, `previa-geracao-fixos`, `projetar-proximos-meses`, `sugerir-fixos`), `budget` (provisão no resumo). Web: `FormRecorrencia`, `PaginaFixos`, Mês, Parcelas. Migração: `recorrencia.periodicidade_meses smallint NOT NULL DEFAULT 1 CHECK (… IN (1,2,3,6,12))`, só aditiva e compatível com a versão anterior (padrão mensal).

**Dependências e riscos.** Altera a RN-REC-01 (precisa de RN nova e teste da geração idempotente com a chave `(recorrencia_id, competencia)` inalterada). Cotas: um anual conta como 1 recorrência. Risco: o fixo anual com valor variável (IPVA muda todo ano) usa o último valor e "a confirmar" (RN-REC-03).

**Privacidade e LGPD.** Sem dado novo.

**Critérios de aceitação (resumo).**
- **PF06-CA-01** · Dado um fixo anual de IPVA em março de R$ 1.800,00, quando gero fevereiro, então nada é criado; quando gero março, então é criado 1 lançamento de 180000 centavos.
- **PF06-CA-02** · Dado anuais de R$ 1.800,00, R$ 1.200,00 e R$ 2.040,00, quando abro o Mês, então a provisão mostra R$ 420,00 por mês.
- **PF06-CA-03** · Dado gerar março duas vezes, quando confiro, então existe um único lançamento do IPVA (idempotência).
- **PF06-CA-04** · Dado periodicidade 5, quando gravo, então recebo 422 com o campo indicado.
- **PF06-CA-05** · Dado fixos mensais já existentes, quando a migração roda, então todos ficam com periodicidade 1 e a geração não muda (teste de migração sobre dados).

**Por que Próximo.** Alto valor para quem tem carro e casa; exige migração e mudança de regra, então vem depois dos ganhos rápidos.

---

### PF-07 · Simulador "Posso comprar?"

**Categoria:** planejamento · **Esforço:** M · **Prioridade:** Próximo

**Problema.** O autor quer comprar um celular de R$ 3.600,00 e pensa: "à vista no Pix, 10x no C6 ou 12x no PicPay?". Hoje a prévia do parcelamento mostra as parcelas, mas não o efeito nos próximos meses. Esse efeito foi descartado do escopo da T2-O2 ("efeito de cada parcela na `PreviaParcelamento`") e não ficou registrado no backlog.

**Como funciona.**
1. Na tela Parcelas (e em "Mais opções → Simular" da folha), o usuário informa valor, número de parcelas e meio.
2. O app mostra, lado a lado com a projeção atual (#2): em que fatura cai a primeira parcela (RN-LAN-03), o comprometimento mês a mês com e sem a compra, o mês mais apertado e quando a sobra fica negativa, se ficar.
3. Pode comparar até 3 cenários ("Pix à vista", "10x C6", "12x PicPay").
4. "Registrar esta compra" abre a folha já preenchida com o cenário escolhido.

**Valor e métrica.** Decisão de compra informada, menos parcelamento que estrangula o orçamento. Métrica: simulações por mês e % que viram lançamento (contadores agregados).

**Onde mexe.** Preferência por cálculo **no cliente**: a projeção já vem de `GET /projecao`, e a competência está em `packages/shared/competencia.ts`; nenhuma escrita. Se o cálculo no servidor for preferível, `POST /projecao/simulacao` só de leitura. Web: `PaginaParcelas`, `ProjecaoDosMeses`, `PreviaParcelamento`, folha. Sem migração.

**Dependências e riscos.** Depende da projeção #2 (entregue). Risco: confundir simulação com compromisso; a tela tem o título "Simulação, nada foi gravado". Parcelas somam em centavos; parcela com resto (R$ 3.600,00 em 7x) mostra a diferença na última, igual ao que o usuário vai lançar.

**Privacidade e LGPD.** Nada gravado.

**Critérios de aceitação (resumo).**
- **PF07-CA-01** · Dado R$ 3.600,00 em 10x no C6 em 20/12 (fecha 2), quando simulo, então a primeira parcela aparece na competência de dezembro e as 10 parcelas somam 360000 centavos.
- **PF07-CA-02** · Dado uma projeção com sobra de R$ 200,00 em março, quando simulo uma parcela de R$ 360,00, então março aparece com "Falta R$ 160,00" em texto.
- **PF07-CA-03** · Dado 3 cenários, quando comparo, então cada um mostra o mês mais apertado.
- **PF07-CA-04** · Dado uma simulação, quando saio da tela, então nenhum lançamento foi criado e nenhuma cota foi consumida.
- **PF07-CA-05** · Dado 121 parcelas, quando simulo, então o campo explica o limite de 120 (`ck_parc_total`).

**Por que Próximo.** Valor alto e baixo risco (só leitura), mas faz mais sentido depois que o PF-06 colocar os anuais na projeção.

---

### PF-08 · Central de avisos

**Categoria:** alertas e insights · **Esforço:** M · **Prioridade:** Próximo

**Problema.** Os dados para alertar já existem, mas o usuário precisa ir atrás: o ritmo acima do limite aparece só no Mês; uma cobrança repetida no cartão passa despercebida até a conferência; a última parcela da moto termina e ninguém avisa que R$ 350,00 por mês ficaram livres.

**Como funciona.**
1. Um sino no topo com contador e a tela "Avisos", calculados **na leitura** (sem agendador, como a cortesia da RN-PLA-06).
2. Avisos da primeira versão, cada um com limiar explícito e um link para a tela que resolve:
   - **Ritmo:** gasto por dia acima do disponível por 3 dias seguidos (RN-MES-07).
   - **Fatura maior que o normal:** fatura prevista ≥ 20% acima da média dos 3 meses anteriores do mesmo cartão.
   - **Categoria fora do padrão:** gasto da categoria no mês ≥ 1,5 × a mediana dos 6 meses anteriores (só com ≥ 3 meses de dado).
   - **Possível cobrança repetida:** mesmo meio, valor e estabelecimento em até 3 dias, fora de parcela (a RN-LAN-07 só olha a mesma data).
   - **Parcelamento terminando:** "Última parcela de Moto em março: libera R$ 350,00 por mês a partir de abril."
   - **A receber parado:** responsável com saldo positivo há mais de 60 dias sem acerto.
   - **Novidades dos fixos** (#5) passam a morar aqui também.
3. Cada aviso pode ser dispensado; a dispensa vale para aquela ocorrência (aviso + competência), guardada no servidor para valer em todos os aparelhos.

**Sobreposição.** A funcionalidade 4 (lembretes por e-mail ou Web Push) é o canal futuro desses avisos; sem ela, a central já entrega valor dentro do app. Avisos de 50/30/20 só existem com o modo ligado (D-03).

**Valor e métrica.** Transformar dado em ação. Métrica: avisos abertos ÷ avisos exibidos; % de avisos de "cobrança repetida" que terminam em exclusão ou estorno (contagens agregadas).

**Onde mexe.** API: `budget` (`consultar-avisos`, com leitura de `ledger`, `settlement` e `statement`), tabela `aviso_dispensado (usuario_id, chave, competencia)`. Web: componente do topo, rota "Avisos", Mês (substitui parte de `PendenciasMes`).

**Dependências e riscos.** Desempenho: várias agregações por leitura; medir com o log de consulta lenta (O-03) e respeitar o p95 de 300 ms (RNF-12), com cache de 30 s no cliente (M-08). Risco de "alarme demais": no máximo 5 avisos ativos, ordenados por gravidade, e limiares revisáveis.

**Privacidade e LGPD.** Tudo é do próprio usuário; tabela nova entra na exportação e na exclusão.

**Critérios de aceitação (resumo).**
- **PF08-CA-01** · Dado dois lançamentos de R$ 89,90 "Netflix" no C6 em 05/12 e 06/12, fora de parcela, quando abro os avisos, então vejo "Possível cobrança repetida" com link para os dois.
- **PF08-CA-02** · Dado um parcelamento cuja última parcela é março, quando abro os avisos em fevereiro, então vejo quanto fica livre a partir de abril.
- **PF08-CA-03** · Dado que dispensei um aviso, quando abro em outro aparelho, então ele não aparece; quando a condição se repete na competência seguinte, então aparece de novo.
- **PF08-CA-04** · Dado o modo 50/30/20 desligado, quando abro os avisos, então nenhum menciona grupos de orçamento.
- **PF08-CA-05** · Dado menos de 3 meses de histórico, quando abro os avisos, então "categoria fora do padrão" não aparece.

**Por que Próximo.** É uma das três apostas (ver seção 6), mas fica melhor depois do PF-03, porque avisos por categoria dependem de categoria preenchida.

---

### PF-09 · Revisão do mês e retrospectiva do ano

**Categoria:** análise e hábito · **Esforço:** M · **Prioridade:** Próximo

**Problema.** O autor fecha o mês em partes: confirma fixos, classifica pendentes, confere faturas, cobra a Mãe, olha a reserva. Não há um momento que amarre tudo e diga "novembro foi assim". Sem esse ritual, o app vira registro, não aprendizado.

**Como funciona.**
1. **Revisão do mês:** nos primeiros 10 dias de cada mês, o Mês mostra "Revisar novembro". A revisão é uma lista de verificação com o estado de cada item: fixos a confirmar, pendentes de classificação, faturas não fechadas, acertos em aberto, meta da reserva (realizado × meta).
2. No fim, uma página de resumo: saldo final, as 3 categorias que mais pesaram e a variação sobre a média dos 3 meses anteriores, um destaque positivo ("gastou 18% menos com delivery") e um campo de nota livre ("mês do conserto do carro").
3. O mês fica marcado como "revisado"; o Anual mostra a marca e a nota.
4. **Retrospectiva do ano** (em janeiro, para o ano anterior): total gasto e recebido, mês mais econômico, categoria que mais cresceu, reserva acumulada, parcelas quitadas, juros e anuidade pagos (de `fatura_item` `ENCARGO`/`ANUIDADE`), km rodados (veículo, se houver). Opção de salvar uma imagem **só com percentuais** para compartilhar.

**Valor e métrica.** Hábito mensal e retenção. Métrica: % de contas ativas que revisam ao menos 1 mês por trimestre; retenção em 90 dias de quem revisa × quem não revisa (contagens agregadas).

**Onde mexe.** API: `budget` (`consultar-revisao-mes`, `marcar-mes-revisado`, consulta anual de encargos via `statement`). Web: Mês, Anual, rota nova. Migração: `revisao_mes (usuario_id, competencia, revisado_em, nota varchar(500))`.

**Dependências e riscos.** Reaproveita resumo, #3 e reserva. A nota é texto livre: nunca em log (RNF-11). Imagem gerada no cliente; com modo discreto, sem valores.

**Privacidade e LGPD.** Nota livre é dado do usuário: exportação, exclusão, nenhum acesso do admin.

**Critérios de aceitação (resumo).**
- **PF09-CA-01** · Dado 3 pendentes e 1 fatura não fechada em novembro, quando abro "Revisar novembro" em 03/12, então os dois itens aparecem como pendentes com link.
- **PF09-CA-02** · Dado que marco novembro como revisado com nota, quando abro o Anual, então novembro mostra a marca e a nota.
- **PF09-CA-03** · Dado faturas de 2026 com R$ 120,00 de anuidade e R$ 67,00 de juros, quando abro a retrospectiva em janeiro de 2027, então vejo R$ 187,00 de encargos.
- **PF09-CA-04** · Dado um mês sem lançamentos, quando abro a revisão, então vejo estado vazio, sem percentuais divididos por zero.
- **PF09-CA-05** · Dado a imagem de compartilhamento, quando a gero, então ela não contém nenhum valor em reais.

**Por que Próximo.** Precisa da central de avisos e da classificação em dia para o resumo ser confiável; a retrospectiva pode ser antecipada como fatia pequena em janeiro, se o autor quiser aproveitar a data.

---

### PF-10 · Indicadores de saúde financeira, com explicação

**Categoria:** educação financeira · **Esforço:** P a M · **Prioridade:** Depois

**Problema.** Júlia não sabe se está "bem". Ela vê números, mas não sabe o que significam. Apps que dão "nota" soam moralistas; ela quer entender.

**Como funciona.** Uma seção "Sua saúde financeira" no Anual (ou Mais → Indicadores), com 5 indicadores, cada um com **o que é, por que importa e de onde vem o número**, sem nota nem ranking:
1. **Reserva em meses de despesa:** saldo da reserva ÷ média da despesa mensal dos últimos 6 meses.
2. **Renda comprometida com parcelas:** parcelas do próximo mês ÷ receita fixa.
3. **Taxa de poupança:** aportes ÷ receitas dos últimos 12 meses.
4. **Peso do crédito:** % das despesas que passaram por cartão de crédito.
5. **Juros e encargos pagos** no ano (de `fatura_item`), com dica de como evitar rotativo e anuidade.

As referências são apresentadas como referências de mercado ("muitos planejadores sugerem 3 a 6 meses de reserva"), sem afirmar regra. Nada menciona 50/30/20 com o modo desligado (D-03).

**Valor e métrica.** Educação no contexto do próprio dado. Métrica: aberturas da seção e clique em "o que é"; variação da reserva em meses nas contas que abrem (agregado).

**Onde mexe.** API: `budget` (consulta única), `statement` (encargos). Web: Anual. Razões calculadas em pontos-base inteiros (ADR-03), nunca em ponto flutuante. Sem migração.

**Dependências e riscos.** Reaproveita reserva, projeção e resumo. Risco de tom: revisão de microtexto antes de publicar; sem vermelho para "ruim".

**Privacidade e LGPD.** Sem dado novo.

**Critérios de aceitação (resumo).**
- **PF10-CA-01** · Dado reserva de R$ 9.000,00 e despesa média de R$ 3.000,00, quando abro, então vejo "3 meses" e a explicação.
- **PF10-CA-02** · Dado menos de 3 meses de histórico, quando abro, então o indicador diz "dados insuficientes", nunca zero (como a RN-VEI-07).
- **PF10-CA-03** · Dado o modo discreto, quando abro, então os percentuais aparecem e os valores em reais ficam ocultos.
- **PF10-CA-04** · Dado o modo 50/30/20 desligado, quando abro, então nenhum texto o menciona.

**Por que Depois.** Valor real, mas depende de dados limpos (PF-03) e do caixa (PF-05) para ficar completo; não resolve uma dor urgente.

---

### PF-11 · Cobrar o responsável: Pix copia-e-cola (A) e extrato por link (B)

**Categoria:** compartilhamento · **Esforço:** A: P · B: M · **Prioridade:** A: Agora · B: Próximo

**Problema.** O autor copia o resumo do "a receber" (RF-ARE-04) e manda para a Mãe. Dona Lúcia pergunta "qual é a chave?" e "o que é esse Comper de 82,90?". O autor digita a chave, explica item por item e depois registra o acerto à mão.

**Como funciona.**
- **Fatia A, Pix copia-e-cola:** em S-16, ao lado de "Copiar", o botão "Cobrar por Pix" gera o código Pix estático (padrão BR Code do Banco Central) com a chave do usuário, o nome, a cidade e o valor devido. O código é gerado **no aparelho**; a chave Pix fica guardada **só no aparelho** (como o modo discreto), informada uma vez. Opcional: QR code na tela para a Mãe escanear.
- **Fatia B, extrato por link:** "Compartilhar extrato" cria um link de leitura, com validade de 1 a 30 dias e revogável, que mostra **só** as partes daquele responsável num período (data, estabelecimento, valor da parte), os acertos e o saldo, com o mesmo código Pix. Sem login para o responsável (D-01 continua valendo). A página pública não mostra nada do titular nem de outros responsáveis.

**Sobreposição.** A funcionalidade 2 ("cobrança do a receber por mensagem") saiu do plano por depender de WhatsApp. Esta proposta não envia mensagem: gera um código e um link que o usuário compartilha como quiser.

**Valor e métrica.** Acerto mais rápido e menos atrito com a família. Métrica: tempo mediano entre o saldo surgir e o acerto ser registrado; códigos Pix gerados e links criados (contadores agregados).

**Onde mexe.** A: só web (`features/a-receber`), função pura de BR Code com CRC16 em `packages/shared`, testada contra exemplos do manual do BC; QR exige uma dependência pequena ou fica para depois. B: API `settlement` (`criar-link-extrato`, `revogar-link-extrato`, `consultar-extrato-publico`), token no padrão do convite (32 bytes, banco guarda só o hash, RN-USR-02), rota pública com limite de taxa; migração `link_extrato (usuario_id, responsavel_id, token_hash, de, ate, expira_em, revogado_em)`; página pública com `noindex` e `Cache-Control: no-store`.

**Dependências e riscos.** B exige **decisão nova (D-)**: P-01 diz que não há compartilhamento entre contas; o link não é conta, mas expõe dado do usuário a terceiro escolhido por ele. Também exige revisão do `revisor-seguranca-isolamento` (enumeração de token, vazamento por cabeçalho `Referer`, cache). Risco de link vazado: validade curta, revogação, período limitado e opção de esconder descrições.

**Privacidade e LGPD.** A: a chave Pix não vai ao servidor. B: o usuário é quem decide compartilhar dado do responsável; a tela explica isso antes de criar o link; links entram na exportação; acessos ao link geram contagem, sem IP guardado além do log padrão.

**Critérios de aceitação (resumo).**
- **PF11-CA-01** · Dado saldo de R$ 82,90 da Mãe e chave Pix informada, quando toco "Cobrar por Pix", então o código copiado tem o valor 82.90 e CRC válido (teste contra o exemplo oficial).
- **PF11-CA-02** · Dado saldo zero ou negativo, quando abro S-16, então "Cobrar por Pix" não aparece.
- **PF11-CA-03** · Dado um link de extrato da Mãe, quando outra pessoa abre, então vê só as partes da Mãe no período e o saldo; nenhum lançamento do titular aparece.
- **PF11-CA-04** · Dado um link revogado ou vencido, quando abro, então recebo a mesma página "Link indisponível" que um token inexistente.
- **PF11-CA-05** · Dado 30 tentativas de token inválido do mesmo IP, quando passa o limite, então a rota responde 429.

**Por que A Agora e B Próximo.** A custa pouco, não tem dado novo no servidor e resolve a maior parte do atrito. B precisa de decisão de produto e revisão de segurança.

---

### PF-12 · Fixos e parcelas divididos

**Categoria:** compartilhamento · **Esforço:** M a G · **Prioridade:** Próximo

**Problema.** A Netflix é dividida com a Ana todo mês e a parcela da moto é meio a meio com o Pai. A divisão (#10) existe, mas fixos e parcelas não a herdam (RN-DIV-06, decisão 18 da T2-O3), então o autor divide 12 parcelas à mão, ou o saldo a receber fica errado.

**Como funciona.**
1. Fixo e parcelamento ganham o bloco "Dividir" (o mesmo `BlocoDivisao`), por partes iguais ou por valor.
2. Cada lançamento gerado já nasce com a divisão (partes iguais seguem RN-DIV-02; por valor, a soma de cada parcela é exata).
3. Editar a divisão do parcelamento vale para as parcelas futuras não conferidas (como RN-PAR-04); a do fixo, para as próximas gerações (como RN-REC-04).

**Sobreposição.** Esta é exatamente a extensão que a T2-O3 deixou fora ("divisão herdada por fixo e parcelamento"). Não repete a #10; completa.

**Valor e métrica.** Saldo a receber correto sem trabalho manual. Métrica: fixos e parcelamentos divididos; queda de edições manuais de divisão em parcelas (contagem agregada).

**Onde mexe.** API: `ledger` (`criar-recorrencia`, `atualizar-recorrencia`, `gerar-fixos`, `criar-parcelamento`, `atualizar-parcelamento`), `settlement` sem mudança (já lê `lancamento_parte`). Web: `FormRecorrencia`, `PreviaParcelamento`. Migração: `recorrencia_divisao` e `parcelamento_divisao`, com FKs compostas como a `lancamento_divisao` (009). Altera RN-DIV-06.

**Dependências e riscos.** A conferência 1:1 não muda (RN-DIV-04). Ajuste de parcela à fatura reescala só aquela parcela. Responsável inativado depois: a geração seguinte desfaz a divisão para o principal e avisa (regra a decidir na spec).

**Privacidade e LGPD.** Tabelas novas na exportação e na exclusão.

**Critérios de aceitação (resumo).**
- **PF12-CA-01** · Dado um parcelamento de 12x R$ 350,01 dividido igualmente entre Eu e Pai, quando é criado, então cada parcela tem partes 17501 e 17500 centavos, a primeira para o principal.
- **PF12-CA-02** · Dado o fixo "Netflix" dividido com Ana, quando gero o mês, então o lançamento nasce dividido e o saldo da Ana aumenta pela parte dela.
- **PF12-CA-03** · Dado parcelas 1 a 3 conferidas, quando mudo a divisão do parcelamento, então só 4 a 12 mudam.
- **PF12-CA-04** · Dado um responsável inativo na divisão do fixo, quando gero o mês, então o lançamento vai inteiro para o principal e aparece um aviso.

**Por que Próximo.** Pedido implícito do uso do autor (a #10 teve impacto 5), mas mexe no núcleo do lançamento e precisa de onda própria, como a T2-O3 recomendou ("núcleo em sequência, nunca em paralelo").

---

### PF-13 · Importar histórico de outros apps e bancos (CSV)

**Categoria:** importação · **Esforço:** M a G · **Prioridade:** Próximo

**Problema.** A importação existente lê a `extrato_cartao.xlsx` do autor (RF-IMP-01). Júlia tem 2 anos de histórico no Mobills e não vai recomeçar do zero; sem o histórico, a #3, a #5, os favoritos e os avisos ficam vazios por meses.

**Como funciona.**
1. Mais → Importar → "De outro app ou banco (CSV)".
2. O app lê as primeiras linhas e pede o mapeamento de colunas: data, descrição, valor, tipo ou sinal, categoria (opcional), conta ou cartão (opcional). Formatos de data e decimal brasileiros e internacionais.
3. Modelos prontos para formatos comuns, **só depois de validados com amostras reais** (como a Q-01 fez com as faturas).
4. Prévia com linhas ignoradas e ambíguas (RF-IMP-03), mapeamento de categorias de origem para as do usuário (criar ou associar) e dos nomes de conta para meios.
5. Gravação idempotente por hash da linha (RN-IMP-06); reimportar não duplica.

**Sobreposição.** "Importação de extrato CSV/OFX para Pix e débito" (RF-FAT-15) está em "Sugestões não escolhidas", com foco em **conferência**. Esta proposta tem outro objetivo: **trazer histórico** de quem chega. O leitor de CSV pode ser reaproveitado depois pela conferência, se ela voltar.

**Valor e métrica.** Ativação e retenção de quem vem de outro app. Métrica: % de contas novas que importam; retenção em 30 dias de quem importou × quem não importou (agregado).

**Onde mexe.** API: `importing` (`previa-csv`, `importar-csv`, reaproveitando `mapeamento` e `importacao-lancamentos`). Web: `features/importacao`. Migração: provavelmente nenhuma (a tabela `importacao` existe); confirmar na spec.

**Dependências e riscos.** Cota: a importação respeita `mesesDeHistorico` e `lancamentosPorMes` (RN-PLA-02); a prévia avisa antes de gravar. Arquivo processado em memória e descartado, no espírito da D-06; limite de tamanho e de linhas; neutralização de fórmulas na leitura (como o CSV exportado já faz). Risco: variedade de formatos; começar com mapeamento manual e só depois modelos.

**Privacidade e LGPD.** O arquivo não é guardado; só os lançamentos aceitos.

**Critérios de aceitação (resumo).**
- **PF13-CA-01** · Dado um CSV com `data;descricao;valor` e "-54,99", quando mapeio as colunas, então a prévia mostra uma despesa de 5499 centavos.
- **PF13-CA-02** · Dado que importo o mesmo arquivo duas vezes, quando confiro, então nenhum lançamento é duplicado.
- **PF13-CA-03** · Dado o plano com 12 meses de histórico e linhas de 18 meses atrás, quando vejo a prévia, então elas aparecem como recusadas pela janela, com explicação.
- **PF13-CA-04** · Dado um arquivo acima do limite de tamanho ou que não é CSV, quando envio, então recebo erro claro e nada é gravado.
- **PF13-CA-05** · Dado uma célula "=HYPERLINK(...)", quando importo, então a descrição é gravada como texto neutralizado.

**Por que Próximo.** Melhor medir no beta da T2-O6 se a falta de histórico é de fato a barreira; com o PF-01 no ar, a pergunta fica respondida em semanas.

---

### PF-14 · Colar notificação do banco, atalhos e "compartilhar com o Extrato"

**Categoria:** mobile e automação · **Esforço:** M · **Prioridade:** Depois

**Problema.** O banco manda "Compra aprovada no cartão final 1234: R$ 54,99 em COMPER". O autor lê, abre o Extrato e redigita os mesmos dados.

**Como funciona.**
1. **Colar:** na folha, o botão "Colar do banco" lê o texto copiado (com gesto do usuário) e um leitor de modelos **local** (expressões regulares no `packages/shared`, por emissor) extrai valor, estabelecimento e final do cartão. A folha abre preenchida; nada é salvo sem o toque em "Salvar".
2. **Compartilhar:** no Android, o Extrato aparece na folha de compartilhamento do sistema (`share_target` no manifest) e o texto compartilhado abre a mesma folha preenchida. No iOS, que não suporta `share_target`, fica o "Colar".
3. **Atalhos do app instalado** (`shortcuts` no manifest): "Novo lançamento", "Lançamentos", "Faturas", com toque longo no ícone.
4. Opcional: o meio de pagamento ganha o campo "final do cartão" (4 dígitos) para escolher o meio sozinho.

**Sobreposição.** "Atalhos do app instalado" está em "Sugestões não escolhidas" (P). A funcionalidade 6 (Telegram com IA) está fora do plano; esta proposta não usa IA nem terceiros: o texto nunca sai do aparelho antes de o usuário salvar.

**Valor e métrica.** Menos digitação no caminho mais frequente. Métrica: % de lançamentos que vieram de "Colar" ou "Compartilhar" (contador agregado) e % de campos corrigidos depois de preencher (qualidade do leitor).

**Onde mexe.** Web: `vite.config.ts` (manifest), rota que recebe o texto, `FolhaLancamento`; leitor em `packages/shared`. API: nenhuma (a criação é a de sempre). Migração só para o "final do cartão".

**Dependências e riscos.** Precisa de amostras reais de notificações por banco (como a Q-01); o leitor erra, por isso só preenche e nunca grava. Leitura da área de transferência exige permissão e gesto; tratar recusa sem erro.

**Privacidade e LGPD.** Final do cartão de 4 dígitos é dado de baixo risco (permitido mostrar por padrões de pagamento), mas entra na exportação e na exclusão; o texto colado não é enviado nem guardado.

**Critérios de aceitação (resumo).**
- **PF14-CA-01** · Dado o texto "Compra aprovada ... R$ 54,99 em COMPER", quando toco "Colar do banco", então a folha abre com 5499 centavos e "COMPER", sem salvar.
- **PF14-CA-02** · Dado um texto sem valor reconhecível, quando colo, então a folha abre vazia com a mensagem "Não reconheci este texto" e nada é enviado ao servidor.
- **PF14-CA-03** · Dado o app instalado no Android, quando compartilho um texto com o Extrato, então a folha abre preenchida.
- **PF14-CA-04** · Dado o meio com final 1234, quando colo um texto com "final 1234", então o meio vem selecionado.

**Por que Depois.** Ganho real, mas depende de amostras e o PF-02 (favoritos) resolve boa parte do mesmo atrito com menos custo.

---

### PF-15 · Relatório de despesas dedutíveis do IR

**Categoria:** relatórios e exportação · **Esforço:** P a M · **Prioridade:** Agora (janela sazonal)

**Problema.** Em março, o autor precisa juntar as despesas de saúde e educação de 2026, dele e dos dependentes, para a declaração do Imposto de Renda. Os dados estão no app, espalhados em categorias e responsáveis.

**Como funciona.**
1. Em Cadastros → Categorias, marcar categorias como "dedutível no IR" (Saúde, Educação); um lançamento pode desmarcar individualmente (por exemplo, farmácia, que em geral não é dedutível).
2. Anual → "Despesas dedutíveis de 2026": lista por responsável e por categoria, com data, estabelecimento e valor (a parte de cada um, quando dividido, RN-DIV-03), totais e exportação em CSV.
3. Um lembrete fixo na tela: "guarde os recibos com o CNPJ ou CPF do prestador" e "confira as regras e limites do ano na Receita Federal". O app **não** calcula imposto nem afirma limites, que mudam a cada ano.

**Valor e métrica.** Economia de horas na declaração, num momento em que o usuário lembra do app. Métrica: contas que exportam o relatório entre fevereiro e maio (agregado).

**Onde mexe.** API: `registry` (flag na categoria), `ledger` (flag por lançamento), `budget` (relatório). Web: Cadastros, Anual. Migração: `categoria.dedutivel_ir boolean DEFAULT false` e `lancamento.dedutivel_ir boolean` anulável (nulo = herda da categoria), só aditiva.

**Dependências e riscos.** Não guardar CPF de terceiros: o campo do prestador fica na observação, se o usuário quiser. Risco de o usuário entender o relatório como cálculo oficial: título "Ajuda para a declaração", sem "valor a deduzir".

**Privacidade e LGPD.** Despesa de saúde é dado sensível por natureza (pode revelar condição de saúde): o relatório não sai do app sem ação explícita, entra no modo discreto e nunca em log.

**Critérios de aceitação (resumo).**
- **PF15-CA-01** · Dado a categoria Saúde marcada e 3 despesas dela em 2026, quando abro o relatório de 2026, então vejo as 3, por responsável, com total em centavos exato.
- **PF15-CA-02** · Dado uma despesa de Saúde desmarcada individualmente, quando abro o relatório, então ela não aparece.
- **PF15-CA-03** · Dado uma despesa de Educação dividida entre Eu e Ana, quando abro, então cada um aparece com a sua parte.
- **PF15-CA-04** · Dado o CSV exportado, quando abro na planilha, então segue o padrão do app (`;`, BOM UTF-8, fórmulas neutralizadas).
- **PF15-CA-05** · Dado outro usuário, quando chamo o relatório, então só vejo os meus lançamentos.

**Por que Agora.** Custo pequeno e janela fixa: para ajudar na declaração de 2027 precisa estar no ar até fevereiro.

---

## 4. Outras ideias, menores ou não recomendadas agora

**Pequenas (cabem como fatias de outras ondas):**
- **Histórico do estabelecimento:** tocar no estabelecimento de um lançamento abre total por mês, média, frequência e último valor. O filtro de texto já busca sem competência; falta a visão agregada. Esforço P.
- **Bloqueio do app e entrada por chave de acesso (passkey):** desbloquear com biometria ao voltar ao app. Exige ADR (biblioteca WebAuthn nova) e conversa com o TOTP ainda não feito (RF-AUT-07). Esforço M.
- **Garantia do produto:** data de fim de garantia no lançamento e aviso na central (PF-08). Esforço P.

**Avaliadas e não recomendadas agora:**
- **Conta conjunta do casal (dois logins, mesmos dados):** revoga P-01 e D-01 e muda o modelo de isolamento inteiro (RN-ISO). PF-11 e PF-12 resolvem a maior parte da dor sem isso. Esforço G, risco alto.
- **Anexar foto de comprovante ou nota:** exige armazenamento de arquivos, backup maior e política de retenção, em contraste com o espírito da D-06. Reavaliar depois do C1, se houver plano pago que justifique.
- **Integração Open Finance:** fora do escopo (visão geral, seção 3) e com custo regulatório.
- **Qualquer coisa com IA ou mensageria externa:** fora do plano por decisão do autor (2026-12-18).
- **Teto por categoria e lembretes por e-mail ou push:** já estão no backlog (funcionalidades 3 e 4); PF-04 e PF-08 foram desenhadas para se somar a elas, não para substituí-las.

## 5. Matriz de priorização (valor × esforço)

Valor de 1 a 5, pensando no autor e no público que chega pela T2-O6.

| # | Proposta | Valor | Esforço | Migração | Quadrante |
|---|---|---|---|---|---|
| PF-01 | Primeiros passos guiados | 5 | M | pequena | Aposta de curto prazo |
| PF-02 | Favoritos | 4 | P | opcional | Ganho rápido |
| PF-03 | Classificar em grupo e lembrar | 4 | P a M | sim | Ganho rápido |
| PF-04 | Agenda e melhor cartão | 4 | P a M | não | Ganho rápido |
| PF-05 | Caixa e "vai faltar?" | 5 | G | sim | Aposta grande |
| PF-06 | Fixos não mensais e provisão | 4 | M | sim | Projeto de valor |
| PF-07 | Simulador "Posso comprar?" | 4 | M | não | Projeto de valor |
| PF-08 | Central de avisos | 4 | M | sim | Projeto de valor |
| PF-09 | Revisão do mês e retrospectiva | 4 | M | sim | Projeto de valor |
| PF-10 | Saúde financeira | 3 | P a M | não | Preenchimento |
| PF-11 A | Pix copia-e-cola | 4 | P | não | Ganho rápido |
| PF-11 B | Extrato por link | 3 | M | sim | Projeto, com decisão |
| PF-12 | Fixos e parcelas divididos | 4 (autor) | M a G | sim | Projeto de valor |
| PF-13 | Importar CSV | 4 (público) | M a G | provavelmente não | Projeto, validar antes |
| PF-14 | Colar notificação e atalhos | 3 | M | opcional | Preenchimento |
| PF-15 | Dedutíveis do IR | 3 (4 na estação) | P a M | sim | Ganho rápido sazonal |

```text
 valor
  5 │ PF-01                         PF-05
  4 │ PF-02 PF-11A   PF-03 PF-04    PF-06 PF-07 PF-08 PF-09   PF-12 PF-13
  3 │                PF-15 PF-10    PF-11B PF-14
    └──────────────────────────────────────────────────────────────────── esforço
        P             P a M          M                       M a G / G
```

**Candidatos a diferenciar planos (B3, T2-O7).** Se o autor quiser funcionalidades pagas além das cotas: PF-05 (caixa), PF-13 (importação de outros apps) e PF-15 (relatório do IR) têm valor percebido alto e custo de servidor baixo. PF-01, PF-02 e PF-03 devem ficar em todos os planos, porque sustentam a ativação.

## 6. Sugestão de ondas

As regras de `.claude/rules/temporadas-e-ondas.md` valem: uma onda por vez, e a T2-O5 (UX) está em andamento, seguida da T2-O6 (abertura). Nada abaixo entra na T2-O6 sem decisão do autor. Os identificadores são sugestões; o autor decide se a onda de ativação vem **antes** da cobrança (renumerando a T2-O7 e a T2-O8) ou depois.

| Onda sugerida | Tema | Itens | Migração | Esforço |
|---|---|---|---|---|
| **Ativação e hábito** (recomendo antes da cobrança; senão T2-O8) | Fazer quem chega ficar | PF-01, PF-02, PF-03, PF-04, PF-11 A e, se começar até janeiro, PF-15 | 1 (onboarding, regra de categoria, flags do IR) | 2 a 3 semanas |
| **T3-O1 · Planejar o caixa** | Do "quanto gastei" ao "vai dar?" | PF-06 → PF-07 → PF-05 (nessa ordem: anuais alimentam a projeção, que alimenta o caixa) | 1 | 3 a 4 semanas |
| **T3-O2 · Insights e ritual** | O app avisa e ensina | PF-08 → PF-09 → PF-10 | 1 | 2 a 3 semanas |
| **T3-O3 · Família e migração** | Dividir e trazer o histórico | PF-12, PF-11 B (com D- nova), PF-13; PF-14 se houver amostras | 1 a 2 | 3 a 5 semanas |

Por que a ativação antes da cobrança: a T2-O7 começa pelo Pix manual (C3) justamente para **validar o preço**. Validar preço com usuários que não ativaram mede o abandono, não a disposição a pagar. A onda de ativação é curta e quase toda de esforço P.

## 7. As três apostas

1. **PF-01, primeiros passos guiados.** O produto está abrindo a porta agora (T2-O6) e vai cobrar em seguida (T2-O7). O valor central do Extrato (disponível por dia, competência certa, fatura prevista) só aparece com renda, cartões e fixos configurados, e quem chega de fora não sabe fazer isso. É a alavanca de maior efeito sobre ativação, com esforço M e sem risco de privacidade.
2. **PF-05, caixa ("vai faltar no vencimento?"), entrando pelo PF-04.** É o diferencial que a planilha nunca teve e que nenhum dado novo além do saldo exige: o `dia_vencimento` está cadastrado e não é usado em lugar nenhum. O PF-04 valida a regra de vencimento com custo baixo e entrega valor sozinho; o PF-05 transforma o app de registro em ferramenta de decisão.
3. **PF-08, central de avisos.** Os dados para alertar já existem (ritmo, fatura prevista, parcelas terminando, a receber parado, cobrança repetida), mas o usuário precisa ir atrás. A central transforma isso em ação, sem agendador, e prepara o conteúdo que a funcionalidade 4 (e-mail ou push) vai entregar quando sair do backlog.

**Faça junto, porque custam pouco:** PF-02 (favoritos), PF-03 (classificar em grupo) e PF-11 A (Pix copia-e-cola). E não perca a janela do PF-15 (IR) até fevereiro.

## 8. Próximo passo sugerido

1. O autor marca, nesta lista, o que entra, o que sai e o que vira "Sugestões não escolhidas".
2. O que entrar vai para `melhorias.md` (onda ou backlog) pela skill `abrir-onda` ou `nova-temporada`, com os critérios acima reescritos com o prefixo da onda (`T3-O1 PF05-CA-01`).
3. Decisões que nascem daqui: regra de vencimento da fatura (RN- nova, PF-04/PF-05), periodicidade do fixo (altera RN-REC-01, PF-06), herança de divisão (altera RN-DIV-06, PF-12) e extrato por link (D- nova sobre P-01, PF-11 B).
