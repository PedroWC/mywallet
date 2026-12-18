# Spec: lançamentos por tipo e mês de referência da fatura

Status: **proposta, nada implementado** (2026-12-18). Origem: análise dos tipos de lançamento feita em conversa. Itens marcados *(a confirmar)* dependem de decisão do autor ou de leitura do código ainda não feita.

Registrada em [`melhorias.md`](melhorias.md), funcionalidade 7. Quando for implementada, as regras viram RN- em `03-regras-de-negocio.md`, as histórias entram em `05-historias-de-usuario.md` e a migração segue a skill `nova-migracao`.

## 1. Problema

Os quatro tipos (`DESPESA`, `RECEITA`, `ESTORNO`, `APORTE_RESERVA`) compartilham um único formato de entrada (`baseLancamento` em `packages/shared/src/ledger/esquemas.ts`). A única restrição por tipo é `pagoComReserva` só em `DESPESA` (`ck_lanc_reserva`). Com isso:

- o formulário pede campos que não fazem sentido (categoria e meio de pagamento para aporte);
- o aporte para a reserva herda a regra de competência de cartão, que não faz sentido para ele;
- receita e aporte sem categoria podem cair em "Pendentes de classificação" sem haver o que classificar *(a confirmar na consulta de pendentes)*;
- registrar fica mais lento do que precisa.

Além disso, o rótulo da fatura ("Fatura de MM/AAAA") não segue o modo como o autor nomeia a fatura (seção 5).

## 2. Decisões do autor

| # | Decisão |
|---|---|
| 1 | `estabelecimento` é uma **descrição livre** em qualquer tipo (ex.: "Freelancer João" numa receita). Continua obrigatório. Muda só o rótulo e o placeholder na interface. |
| 2 | A **reserva não é separada por conta**. Não existe nem deve existir movimentação de reserva entre contas. O aporte não tem meio de pagamento. |
| 3 | O objetivo é **manter ou aumentar a agilidade** no registro: preenchimento automático e campos mais intuitivos. |
| 4 | O **mês de referência do lançamento é o mês atual**. Exemplo: o C6 fecha a fatura em 3/12; as compras até 3/12 são da "fatura de novembro" e têm competência de dezembro (seção 5). |

## 3. Campos por tipo

Legenda: **obrigatório** (usuário informa), *auto* (o sistema preenche, o usuário pode ajustar), — (não se aplica, o servidor rejeita se vier).

| Campo | DESPESA | RECEITA | ESTORNO | APORTE_RESERVA |
|---|---|---|---|---|
| `valor` | obrigatório | obrigatório | obrigatório | obrigatório |
| `estabelecimento` (descrição) | obrigatório | obrigatório | obrigatório | *auto* ("Reserva") |
| `data` | *auto* (hoje) | *auto* (hoje) | *auto* (hoje) | *auto* (hoje) |
| `meioPagamentoId` | obrigatório, *auto* pela sugestão | obrigatório, **sem crédito**, *auto* | obrigatório, *auto* da despesa de origem | — (nulo) |
| `responsavelId` | *auto* (padrão) | *auto* (titular) | *auto* da despesa de origem | *auto* (titular), sem campo na tela |
| `categoriaId` | opcional, *auto* pela sugestão | — | opcional, *auto* da despesa de origem | — |
| `pagoComReserva` | opcional | — | — | — |
| `competencia` manual | opcional | opcional | opcional | opcional |
| `observacao` | opcional | opcional | opcional | opcional |
| `confirmarDuplicidade` | sim | sim | sim | não |
| `aConfirmar` | só por recorrência | só por recorrência | — | — |
| `conferido` / fatura fechada | só em crédito | — | só em crédito | — |
| parcelamento | sim | — | — | — |
| recorrência | sim | sim | — | sim |
| importação (CSV e fatura) | sim | sim | sim | — |

Mudanças em relação ao que existe hoje:

- `categoriaId` deixa de ser aceita em `RECEITA` e `APORTE_RESERVA`.
- `meioPagamentoId` passa a ser nulo em `APORTE_RESERVA` e proibido para crédito em `RECEITA`.
- `parcelamento_id` só em `DESPESA`; `conferido` só em `DESPESA` e `ESTORNO`.

## 4. Preenchimento automático e agilidade

1. **Formulário por tipo.** O seletor de tipo fica no topo, com Despesa como padrão. Os campos "—" da tabela não aparecem. O aporte vira um formulário de um campo (valor).
2. **Tipo pela descrição.** `SugestaoEstabelecimentoDto` já devolve `tipo`, `meioPagamentoId`, `responsavelId` e `categoriaId`. Escolher uma sugestão de "Freelancer João" já seleciona Receita e preenche o resto. *(a confirmar em `FormLancamento.tsx` se o `tipo` da sugestão já é aplicado.)*
3. **Estorno a partir da despesa.** Ação "Estornar" no detalhe de uma despesa abre o estorno com valor, meio, categoria e responsável copiados. Sem coluna nova; pode reaproveitar `duplicar.ts`. O vínculo permanente `estornoDeId` fica fora do escopo.
4. **"Completar meta" no aporte.** Preenche o valor com o que falta para a meta do mês (RN-RES-06). Só aparece se houver meta.
5. **Pendentes.** "Pendentes de classificação" lista só `DESPESA` e `ESTORNO` sem categoria. *(a confirmar a consulta atual.)*
6. **Agente (token de API).** Só `valor` e `descricao` bastam; o `tipo` é inferido pela mesma sugestão, com `DESPESA` como padrão. Quais tipos o agente pode criar é decisão pendente (seção 8).

## 5. Mês de referência e rótulo da fatura

**Interpretação a confirmar:** a competência do lançamento não muda. O que muda é o **nome** da fatura exibido ao usuário.

- A **competência** continua sendo a de RN-LAN-03: em crédito, se o dia da data é menor ou igual ao dia de fechamento, a competência é o mês da data; senão, o mês seguinte. Ou seja, é o mês "atual" em que a fatura é paga e o gasto pesa no orçamento.
- O **rótulo da fatura** passa a ser o **mês anterior à competência**. Hoje o app mostra "Fatura de MM/AAAA" com a própria competência (`textos.ts:214`, `HU` de `05-historias-de-usuario.md:107`, wireframe de `08-telas.md:134`).

Exemplo com o C6 (fechamento dia 3):

| Data da compra | Competência (mês de referência) | Rótulo da fatura hoje | Rótulo proposto |
|---|---|---|---|
| 2/12/2026 | 12/2026 | Fatura de 12/2026 | Fatura de novembro |
| 3/12/2026 | 12/2026 | Fatura de 12/2026 | Fatura de novembro |
| 4/12/2026 | 01/2027 | Fatura de 01/2027 | Fatura de dezembro |

Regras propostas:

- Rótulo = nome do mês de `competencia − 1`, para qualquer dia de fechamento. É determinístico e bate com o exemplo. Para fechamento no fim do mês (ex.: dia 25) o nome também seria o mês anterior; se o autor preferir outro critério, ver pergunta Q-1.
- O rótulo é só de exibição. Nada muda em `lancamento.competencia`, em `fatura.competencia`, no casamento da conferência (RN-FAT-04), nos totais do mês, no 50/30/20 nem nas parcelas.
- `RECEITA` e `APORTE_RESERVA` não têm fatura e, portanto, não têm rótulo de fatura.
- O formato é "Fatura de novembro" (nome do mês), com o ano só quando for diferente do ano corrente. O texto sai de uma única função em `lib/textos.ts`.

## 6. Contrato e dados

**Zod (`packages/shared`).** Trocar `baseLancamento` por união discriminada por `tipo`; campo que não se aplica ao tipo é rejeitado com `422` e `code` estável (`LANCAMENTO_CAMPO_NAO_APLICAVEL`), em vez de ignorado. `lancamentoAtualizacaoSchema` segue a mesma união. O tipo do lançamento não é editável quando isso criaria campo proibido (trocar de Despesa para Aporte exige limpar categoria e meio; definir o comportamento na edição, ver Q-3).

**Migração (próxima numeração, após a 002 do token de API).** Compatível com a versão anterior e com caminho de volta:

1. `lancamento.meio_pagamento_id` passa a aceitar nulo, com `CHECK (tipo = 'APORTE_RESERVA' OR meio_pagamento_id IS NOT NULL)`.
2. Mesma mudança em `recorrencia.meio_pagamento_id` (recorrência aceita `APORTE_RESERVA`, `ck_rec_tipo`).
3. `CHECK` por tipo: `parcelamento_id IS NULL OR tipo = 'DESPESA'` e `conferido = false OR tipo IN ('DESPESA','ESTORNO')`. Antes de criar, verificar que os dados existentes não violam (consulta de pré-checagem na própria migração, que falha com mensagem clara em vez de corromper).
4. Dados existentes não são reescritos: aportes antigos mantêm o meio e a categoria que já têm. A regra nova vale para a criação e a edição.
5. Volta: remover os `CHECK` novos e, se necessário, preencher o meio nulo com o meio padrão antes de recolocar `NOT NULL`.

**Consultas.** Todo `JOIN` com `meio_pagamento` em lançamento passa a `LEFT JOIN` onde o aporte pode aparecer (listagem, detalhe, resumo, CSV do mês, reserva, a receber). O DTO `LancamentoDto.meioPagamento` passa a `| null`. Isso muda o contrato da API; versionar e manter compatível com o cliente anterior (campo continua presente, só pode vir nulo para aporte).

**Competência do aporte.** Sem meio, a competência é sempre o mês da data (RN-LAN-03, caso "demais meios").

## 7. Regras propostas (a incorporar em `03`)

- **RN-LAN-12** Cada tipo aceita só os campos da seção 3; campo que não se aplica ao tipo é recusado.
- **RN-LAN-13** O rótulo da fatura é o nome do mês anterior à competência; é só de exibição (seção 5).
- **RN-RES-07** O aporte à reserva não tem meio de pagamento nem categoria; a reserva é única do usuário e não é dividida por conta.
- **RN-LAN-06 (ajuste)** "Pendentes de classificação" considera só `DESPESA` e `ESTORNO`.

## 8. Perguntas em aberto

- **Q-1** O rótulo é sempre "mês anterior à competência", ou depende do dia de fechamento (por exemplo, fechamento no fim do mês nomeado pelo próprio mês)? Recomendação: sempre o mês anterior.
- **Q-2** Receita pode usar qualquer meio ou só os que não são crédito? Recomendação: bloquear crédito, pelo deslocamento de competência de RN-LAN-03.
- **Q-3** Ao editar o tipo de um lançamento existente, o sistema limpa os campos que deixam de se aplicar (com aviso) ou bloqueia a troca? Recomendação: limpar com aviso, exceto em lançamento conferido (RN-LAN-08).
- **Q-4** O agente pode criar `APORTE_RESERVA` e `RECEITA`, ou só `DESPESA` e `ESTORNO`? Recomendação: começar só com `DESPESA` e `ESTORNO`.
- **Q-5** Receita de responsável não titular conta no limite diário e no 50/30/20? *(a confirmar em RN-MES-01 e na consulta do resumo.)*

## 9. Fora do escopo

- Vínculo permanente de estorno com a despesa estornada (`estornoDeId`).
- Movimentação de reserva entre contas (não deve existir).
- Mudança da regra de competência (RN-LAN-03) ou do casamento da fatura.
- Renomear o campo `estabelecimento` na API e no banco (só rótulo na interface).

## 10. Fatias de entrega

Cada fatia é vertical, entra por branch e PR com a CI verde.

| Fatia | Conteúdo | Migração |
|---|---|---|
| F1 | Rótulo da fatura (seção 5): função única em `textos.ts`, folha de lançamento, lista de faturas, conferência, `05` e `08` | não |
| F2 | Formulário por tipo, tipo inferido pela sugestão, descrição como rótulo, aporte de um campo, atalho "Estornar", fora dos pendentes | não |
| F3 | União discriminada no zod, `422` para campo não aplicável, aporte sem categoria e receita sem crédito na validação | não |
| F4 | Migração (meio nulo no aporte, `CHECK` por tipo), `LEFT JOIN` nas consultas, DTO com meio nulo | sim |
| F5 | "Completar meta" no aporte e ajuste do agente | não |

F1 é independente e pode ir primeiro. F3 antes de F4 deixa a validação no servidor pronta quando o banco passar a aceitar meio nulo.

## 11. Definição de pronto

Vale a definição de pronto do projeto (`05-historias-de-usuario.md`) e a global: teste antes do código, lint, typecheck e suíte verdes, sem `any` injustificado, entrada validada na borda, autorização no servidor, estados vazio/carregando/erro, acessibilidade, uso no celular, documentação atualizada no mesmo PR, verificação no app rodando, revisão pelos agentes `revisor-regras-de-negocio` e `revisor-seguranca-isolamento`.

### Critérios de aceitação

Cada critério tem pelo menos um teste automatizado nomeado com o ID.

| ID | Dado / Quando / Então | Fatia |
|---|---|---|
| CA-01 | **Dado** um usuário autenticado, **quando** cria um `APORTE_RESERVA` só com `valor`, **então** a API responde 201 com descrição "Reserva", responsável titular, meio nulo, categoria nula e competência igual ao mês da data. | F3, F4 |
| CA-02 | **Dado** um `APORTE_RESERVA`, **quando** a entrada traz `categoriaId` ou `meioPagamentoId`, **então** a API responde 422 com `LANCAMENTO_CAMPO_NAO_APLICAVEL` e nada é gravado. | F3 |
| CA-03 | **Dado** um cartão de crédito com fechamento no dia 3 como meio padrão, **quando** o usuário registra um aporte no dia 5, **então** a competência do aporte é o mês do dia 5, sem deslocamento de fatura. | F4 |
| CA-04 | **Dado** uma `RECEITA`, **quando** o meio informado é de crédito, **então** a API responde 422; com meio que não é crédito, responde 201. | F3 |
| CA-05 | **Dado** uma `RECEITA` com `categoriaId`, **quando** é enviada, **então** a API responde 422 com `LANCAMENTO_CAMPO_NAO_APLICAVEL`. | F3 |
| CA-06 | **Dado** receitas e aportes sem categoria e despesas sem categoria, **quando** o usuário abre "Pendentes de classificação", **então** só as despesas (e estornos) sem categoria aparecem. | F2 |
| CA-07 | **Dado** `pagoComReserva = true` em tipo diferente de `DESPESA`, **quando** é enviado, **então** a API responde 422 (comportamento existente preservado). | F3 |
| CA-08 | **Dado** o banco, **quando** se tenta gravar `parcelamento_id` em lançamento que não é `DESPESA`, ou `conferido = true` em `RECEITA` ou `APORTE_RESERVA`, **então** o `CHECK` recusa a gravação. | F4 |
| CA-09 | **Dado** que o usuário escolhe a sugestão "Freelancer João", registrada antes como `RECEITA`, **quando** a sugestão é aplicada, **então** o formulário seleciona Receita e preenche meio e responsável, sem mostrar categoria. | F2 |
| CA-10 | **Dado** o formulário aberto, **quando** o tipo é Aporte, **então** só o campo de valor é pedido e o envio funciona com o teclado numérico em até dois toques além do valor. | F2 |
| CA-11 | **Dado** uma despesa de crédito, **quando** o usuário toca em "Estornar", **então** o estorno abre com valor, meio, categoria e responsável copiados e nada é gravado antes da confirmação. | F2 |
| CA-12 | **Dado** o C6 com fechamento no dia 3, **quando** a compra é de 3/12/2026, **então** a competência é 12/2026 e o rótulo da fatura é "Fatura de novembro". | F1 |
| CA-13 | **Dado** o mesmo cartão, **quando** a compra é de 4/12/2026, **então** a competência é 01/2027 e o rótulo é "Fatura de dezembro". | F1 |
| CA-14 | **Dado** uma fatura importada com competência 12/2026, **quando** é exibida, **então** o rótulo é "Fatura de novembro" e o casamento da conferência continua usando a competência 12/2026 (RN-FAT-04). | F1 |
| CA-15 | **Dado** uma `RECEITA` ou um `APORTE_RESERVA`, **quando** o lançamento é exibido, **então** nenhum rótulo de fatura aparece. | F1 |
| CA-16 | **Dado** dados existentes (aportes antigos com meio e categoria), **quando** a migração é aplicada, **então** nenhum registro é alterado e o `CHECK` novo passa; a migração falha com mensagem clara se houver violação. | F4 |
| CA-17 | **Dado** a migração aplicada, **quando** a versão anterior do app lê um aporte sem meio, **então** a leitura não quebra (campo presente, valor nulo) e a listagem, o resumo, o CSV do mês e a reserva continuam funcionando. | F4 |
| CA-18 | **Dado** um lançamento de outro usuário, **quando** o usuário tenta ler, editar, estornar ou excluir, **então** a API responde 404 igual ao inexistente (RN-ISO-01..03). | F3, F4 |
| CA-19 | **Dado** um aporte, **quando** o usuário toca em "Completar meta" e há meta no mês, **então** o valor é preenchido com o que falta para a meta; sem meta, o botão não aparece. | F5 |
| CA-20 | **Dado** uma entrada pelo token de agente com `valor` e `descricao`, **quando** o tipo não é enviado, **então** o lançamento é criado como `DESPESA`; tipo não permitido ao agente responde 422 (conforme Q-4). | F5 |

Caminhos de erro e de borda cobertos: campo proibido (CA-02, CA-05, CA-07, CA-08), crédito em receita (CA-04), competência no dia de fechamento e no dia seguinte (CA-12, CA-13), dado legado (CA-16, CA-17), isolamento (CA-18), ausência de meta (CA-19).

## 12. Itens a confirmar no código antes de começar

1. `FormLancamento.tsx` aplica o `tipo` vindo da sugestão?
2. A consulta de pendentes filtra por tipo?
3. Quais consultas fazem `JOIN` com `meio_pagamento` e precisam de `LEFT JOIN`?
4. A geração de recorrência de aporte aceita meio nulo e a interface de fixos permite criar uma?
5. RN-MES-01 e o resumo filtram receita por responsável (Q-5)?
6. Quais telas e textos usam `faturaDe` e o rótulo "Fatura de MM/AAAA" (seção 5)?
