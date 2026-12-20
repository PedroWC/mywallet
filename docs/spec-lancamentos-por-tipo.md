# Spec: lançamentos por tipo e mês de referência da fatura

Status: **proposta, nada implementado** (2026-12-18); a F1 (rótulo da fatura, seção 5) foi **descartada** em 2026-12-19. Origem: análise dos tipos de lançamento feita em conversa. Itens marcados *(a confirmar)* dependem de decisão do autor ou de leitura do código ainda não feita.

Registrada em [`melhorias.md`](melhorias.md), funcionalidade 7. Quando for implementada, as regras viram RN- em `03-regras-de-negocio.md`, as histórias entram em `05-historias-de-usuario.md` e a migração segue a skill `nova-migracao`.

## 1. Problema

Os quatro tipos (`DESPESA`, `RECEITA`, `ESTORNO`, `APORTE_RESERVA`) compartilham um único formato de entrada (`baseLancamento` em `packages/shared/src/ledger/esquemas.ts`). A única restrição por tipo é `pagoComReserva` só em `DESPESA` (`ck_lanc_reserva`). Com isso:

- o formulário pede campos que não fazem sentido (categoria e meio de pagamento para aporte);
- o aporte para a reserva herda a regra de competência de cartão, que não faz sentido para ele;
- receita e aporte sem categoria podem cair em "Pendentes de classificação" sem haver o que classificar *(a confirmar na consulta de pendentes)*;
- registrar fica mais lento do que precisa.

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

## 5. Mês de referência e rótulo da fatura: descartado

**Descartada em 2026-12-19 (T2-O1).** A proposta era exibir a fatura com o nome do mês anterior à competência ("Fatura de novembro" para a compra de 3/12 no C6). O D-09 (convenção `INICIO_CICLO`, migração 006) mudou o ponto de partida: com o padrão atual a competência já é o mês em que o ciclo começa, que é o mês que o autor chama de fatura. O rótulo "competência − 1" passaria a mostrar o mês errado.

Consequências:

- A decisão 4 da seção 2 fica coberta pelo D-09; nada mais a fazer nesta spec sobre competência.
- Não existe RN-LAN-13, não há fatia F1 e os antigos CA-12 a CA-15 foram retirados.
- A Q-1 deixa de existir. Se o rótulo voltar a ser desejado, é uma funcionalidade nova, com spec própria.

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
- **RN-RES-07** O aporte à reserva não tem meio de pagamento nem categoria; a reserva é única do usuário e não é dividida por conta.
- **RN-LAN-06 (ajuste)** "Pendentes de classificação" considera só `DESPESA` e `ESTORNO`.

## 8. Perguntas em aberto

- ~~Q-1~~ (rótulo da fatura): descartada com a seção 5.
- **Q-2** Receita pode usar qualquer meio ou só os que não são crédito? Recomendação: bloquear crédito, pelo deslocamento de competência de RN-LAN-03.
- **Q-3** Ao editar o tipo de um lançamento existente, o sistema limpa os campos que deixam de se aplicar (com aviso) ou bloqueia a troca? Recomendação: limpar com aviso, exceto em lançamento conferido (RN-LAN-08).
- **Q-4** O agente pode criar `APORTE_RESERVA` e `RECEITA`, ou só `DESPESA` e `ESTORNO`? Recomendação: começar só com `DESPESA` e `ESTORNO`.
- **Q-5** Receita de responsável não titular conta no limite diário e no 50/30/20? *(a confirmar em RN-MES-01 e na consulta do resumo.)*

**Respondidas na abertura da T2-O3 (2026-12-20)**, ver `superpowers/specs/2026-12-20-t2-o3-nucleo-do-lancamento-design.md`: Q-2 bloquear crédito em receita; Q-3 limpar com aviso; Q-4 agente só `DESPESA` e `ESTORNO`; Q-5 sem mudança, com teste de caracterização. Novos CA-21 e CA-22; CA-20 emendado.

## 9. Fora do escopo

- Vínculo permanente de estorno com a despesa estornada (`estornoDeId`).
- Movimentação de reserva entre contas (não deve existir).
- Mudança da regra de competência (RN-LAN-03) ou do casamento da fatura.
- Renomear o campo `estabelecimento` na API e no banco (só rótulo na interface).

## 10. Fatias de entrega

Cada fatia é vertical, entra por branch e PR com a CI verde.

| Fatia | Conteúdo | Migração |
|---|---|---|
| ~~F1~~ | Rótulo da fatura: **descartada** (seção 5) | n/a |
| F2 | Formulário por tipo, tipo inferido pela sugestão, descrição como rótulo, aporte de um campo, atalho "Estornar", fora dos pendentes | não |
| F3 | União discriminada no zod, `422` para campo não aplicável, aporte sem categoria e receita sem crédito na validação | não |
| F4 | Migração (meio nulo no aporte, `CHECK` por tipo), `LEFT JOIN` nas consultas, DTO com meio nulo | sim |
| F5 | "Completar meta" no aporte e ajuste do agente | não |

F3 antes de F4 deixa a validação no servidor pronta quando o banco passar a aceitar meio nulo.

## 11. Definição de pronto

Vale a definição de pronto do projeto (`05-historias-de-usuario.md`) e a global: teste antes do código, lint, typecheck e suíte verdes, sem `any` injustificado, entrada validada na borda, autorização no servidor, estados vazio/carregando/erro, acessibilidade, uso no celular, documentação atualizada no mesmo PR, verificação no app rodando, revisão pelos agentes `revisor-regras-de-negocio` e `revisor-seguranca-isolamento`.

### Critérios de aceitação

Cada critério tem pelo menos um teste automatizado nomeado com o ID. Os antigos CA-12 a CA-15 (rótulo da fatura, F1) foram retirados com a seção 5; os números ficam sem uso para não renumerar o restante.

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
| CA-16 | **Dado** dados existentes (aportes antigos com meio e categoria), **quando** a migração é aplicada, **então** nenhum registro é alterado e o `CHECK` novo passa; a migração falha com mensagem clara se houver violação. | F4 |
| CA-17 | **Dado** a migração aplicada, **quando** a versão anterior do app lê um aporte sem meio, **então** a leitura não quebra (campo presente, valor nulo) e a listagem, o resumo, o CSV do mês e a reserva continuam funcionando. | F4 |
| CA-18 | **Dado** um lançamento de outro usuário, **quando** o usuário tenta ler, editar, estornar ou excluir, **então** a API responde 404 igual ao inexistente (RN-ISO-01..03). | F3, F4 |
| CA-19 | **Dado** um aporte, **quando** o usuário toca em "Completar meta" e há meta no mês, **então** o valor é preenchido com o que falta para a meta; sem meta, o botão não aparece. | F5 |
| CA-20 | **Dado** uma entrada pelo token de agente com `valor` e `descricao`, **quando** o tipo não é enviado, **então** o lançamento é criado como `DESPESA`; tipo não permitido ao agente responde 422 (conforme Q-4). | F5 |

Caminhos de erro e de borda cobertos: campo proibido (CA-02, CA-05, CA-07, CA-08), crédito em receita (CA-04), dado legado (CA-16, CA-17), isolamento (CA-18), ausência de meta (CA-19).

## 12. Itens a confirmar no código antes de começar

1. `FormLancamento.tsx` aplica o `tipo` vindo da sugestão?
2. A consulta de pendentes filtra por tipo?
3. Quais consultas fazem `JOIN` com `meio_pagamento` e precisam de `LEFT JOIN`?
4. A geração de recorrência de aporte aceita meio nulo e a interface de fixos permite criar uma?
5. RN-MES-01 e o resumo filtram receita por responsável (Q-5)?
6. Quais telas e textos usam `faturaDe` e o rótulo "Fatura de MM/AAAA" (seção 5)?
