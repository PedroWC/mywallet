# Spec: dividir um lançamento entre responsáveis (#10)

Status: **proposta, nada implementado** (2026-12-19). Escrita na T2-O1; implementada na T2-O3, **depois** da funcionalidade 7 (`spec-lancamentos-por-tipo.md`) e antes das etiquetas (#8). As perguntas da seção 7 se respondem ao abrir a T2-O3 (skill `abrir-onda`). Migração prevista: 009 (a numeração real segue `db/migrations/`).

## 1. Problema

Hoje cada lançamento tem um só responsável (`lancamento.responsavel_id`, RN-ARE-01). Uma compra de R$ 100,00 que é metade do autor e metade de outra pessoa obriga a escolher um dono ou a criar dois lançamentos. Dois lançamentos quebram a conferência da fatura: `fatura_item.lancamento_id` tem `uq_fi_lancamento UNIQUE`, então um item da fatura casa com **um** lançamento. A divisão precisa ficar **dentro** de um lançamento.

## 2. Decisões já tomadas

| # | Decisão | Origem |
|---|---|---|
| 1 | A divisão é por tabela-filha `lancamento_divisao` (uma linha por responsável), dentro do mesmo lançamento. Não se criam lançamentos extras. | `melhorias.md` #10 |
| 2 | Lançamento sem divisão continua valendo como hoje (um responsável, 100%). | `melhorias.md` #10 |
| 3 | Dinheiro em centavos inteiros; a soma das partes é **exatamente** o total (ADR-03). | RNF-19 |

## 3. Modelo de dados (proposto)

```text
lancamento_divisao
  id              integer GENERATED ALWAYS AS IDENTITY
  usuario_id      integer NOT NULL  -- FK usuario ON DELETE CASCADE; índice iniciado por usuario_id
  lancamento_id   integer NOT NULL  -- FK lancamento ON DELETE CASCADE
  responsavel_id  integer NOT NULL  -- FK responsavel
  valor           numeric(14,2) NOT NULL CHECK (valor > 0)
  UNIQUE (lancamento_id, responsavel_id)
```

- `lancamento.responsavel_id` continua preenchido com o **responsável principal** (o que paga ou titular), para a versão anterior da API e as consultas que não conhecem a divisão.
- Invariante, validada no caso de uso e conferida por teste: `SUM(valor)` da divisão = `lancamento.valor`. Não vira `CHECK` (o PostgreSQL não valida soma entre tabelas).
- Migração só aditiva (tabela nova); a versão anterior ignora a tabela. Caminho de volta: `DROP TABLE lancamento_divisao`. Lançamentos antigos não ganham linhas.

## 4. Regras (RN- novas, a incorporar em `03`)

- **RN-DIV-01** Um lançamento `DESPESA` pode ser dividido entre 2 ou mais responsáveis ativos do próprio usuário; a soma das partes é o valor do lançamento, em centavos.
- **RN-DIV-02** O resto de centavos que não divide exato vai para o responsável principal (ver Q-1).
- **RN-DIV-03** Totais por responsável (RF-MES-04), saldo a receber (RN-ARE-02) e `incluir_terceiros_no_saldo` (RN-ARE-04) usam a parte de cada responsável, não o valor inteiro do lançamento.
- **RN-DIV-04** A divisão não altera competência, fatura, conferência (RN-FAT), parcelas nem o valor total do mês; só a atribuição por responsável.
- **RN-DIV-05** Desfazer a divisão devolve o lançamento ao responsável principal, com o valor inteiro.
- **RN-DIV-06** `ESTORNO`, `RECEITA` e `APORTE_RESERVA` não se dividem nesta entrega (ver Q-5).
- **RN-DIV-07** Excluir o lançamento ou o usuário remove a divisão em cascata; excluir a conta a inclui na exportação (RF-CFG-02, seção `divisoes`).

## 5. Contrato da API (proposto)

- `POST /lancamentos` e `PUT /lancamentos/:id` aceitam `divisao?: { responsavelId, valor }[]` (centavos). Ausente = sem divisão; `[]` desfaz.
- `LancamentoDto` ganha `divisao: { responsavelId, valor }[]` (vazia quando não dividido).
- Erros com `code` estável: `DIVISAO_SOMA_INVALIDA` (422), `DIVISAO_RESPONSAVEL_REPETIDO` (422), `DIVISAO_MINIMO_DOIS` (422), `CADASTRO_INATIVO` ou 404 para responsável alheio (RN-ISO).
- `usuario_id` nunca vem do corpo; todo acesso à tabela-filha filtra por ele (RN-ISO-01..03).

## 6. Fatias verticais

| Fatia | Conteúdo | Migração |
|---|---|---|
| D0 | Teste de **caracterização** das consultas de `budget` e `settlement` antes de qualquer mudança | não |
| D1 | Migração 009, repositório e caso de uso (criar, editar e desfazer a divisão) com teste de propriedade da soma | sim |
| D2 | Consultas: totais por responsável, saldo a receber, 50/30/20 e CSV do mês usam a parte | não |
| D3 | Interface: dividir no formulário, indicação na lista, editar e desfazer | não |
| D4 | Exportação e exclusão de conta; agente (se Q-4 permitir) | não |

## 7. Perguntas em aberto

- **Q-1** Quem fica com o resto de centavos (R$ 100,01 em três partes)? Recomendação: o responsável principal, como RN-DIV-02, por ser determinístico e fácil de explicar.
- **Q-2** Como o usuário informa a divisão: percentual, valor fixo ou partes iguais? Recomendação: partes iguais como atalho e valor por responsável como forma geral; percentual só como conversão na tela, gravando sempre valor.
- **Q-3** Lançamento **conferido** pode ser dividido ou ter a divisão alterada? Recomendação: sim, sem alterar o total; pede a segunda confirmação de RN-LAN-08.
- **Q-4** O agente (token de API) pode dividir? Recomendação: não na primeira entrega; reduz superfície e o caso de uso é do app.
- **Q-5** `ESTORNO` de um lançamento dividido: divide proporcionalmente? Recomendação: deixar fora (RN-DIV-06) e tratar o estorno como lançamento do responsável principal até haver demanda.
- **Q-6** Parcelas e fixos: a divisão vale para o parcelamento inteiro? Recomendação: fora desta entrega; aplicar só a lançamento avulso e a cada parcela gerada, por edição.
- **Q-7** Dividir com um responsável **inativo** é permitido? Recomendação: não (como no restante do app).

**Respondidas na abertura da T2-O3 (2026-12-20)**, ver `superpowers/specs/2026-12-20-t2-o3-nucleo-do-lancamento-design.md`, decisões 6 a 14. Mudam em relação ao texto abaixo: RN-DIV-02 (resto de 1 em 1 centavo, começando pelo principal; o exemplo de CA-D04 vira 33,34 + 33,34 + 33,33), RN-DIV-06 (`ESTORNO` também divide, proporcional), sem segunda confirmação em lançamento conferido, principal obrigatório entre as partes, FK composta (RN-ISO-02). Novos CA-D16 a CA-D23. Os achados da revisão da T2-O1 ficam resolvidos.

## 8. Critérios de aceitação

| ID | Dado / Quando / Então | Fatia | Teste previsto |
|---|---|---|---|
| CA-D01 | **Dado** uma despesa de R$ 100,00, **quando** o usuário a divide R$ 50,00 e R$ 50,00 entre titular e outro responsável, **então** a API responde 201 e o DTO traz a divisão. | D1 | integração |
| CA-D02 | **Dado** partes que somam diferente do total, **quando** é enviada, **então** 422 `DIVISAO_SOMA_INVALIDA` e nada é gravado. | D1 | integração |
| CA-D03 | **Dado** qualquer total e qualquer número de partes (2 a 10), **quando** se divide em partes iguais, **então** a soma das partes é exatamente o total e as partes diferem em no máximo 1 centavo. | D1 | propriedade (`fast-check`) |
| CA-D04 | **Dado** R$ 100,01 em três partes iguais, **quando** se divide, **então** o resto de 1 centavo fica com o responsável principal. | D1 | unidade |
| CA-D05 | **Dado** responsável de outro usuário ou inexistente, **quando** entra na divisão, **então** 404 igual ao inexistente. | D1 | isolamento |
| CA-D06 | **Dado** a divisão repetindo o mesmo responsável, **quando** é enviada, **então** 422 `DIVISAO_RESPONSAVEL_REPETIDO`. | D1 | integração |
| CA-D07 | **Dado** um lançamento dividido, **quando** o usuário desfaz a divisão, **então** o responsável principal volta a ter o valor inteiro. | D1 | integração |
| CA-D08 | **Dado** um lançamento dividido com um terceiro, **quando** se consulta o saldo a receber, **então** o terceiro deve só a parte dele (RN-DIV-03). | D2 | integração |
| CA-D09 | **Dado** `incluir_terceiros_no_saldo = false`, **quando** se calcula o saldo e o 50/30/20 do mês, **então** só a parte do titular entra. | D2 | integração |
| CA-D10 | **Dado** as consultas de `budget` e `settlement` antes da mudança, **quando** a divisão é implantada, **então** os resultados para lançamentos sem divisão são idênticos (caracterização). | D0, D2 | caracterização |
| CA-D11 | **Dado** um item de fatura casado com um lançamento dividido, **quando** a conferência roda, **então** o casamento continua um-para-um e o total bate. | D2 | integração |
| CA-D12 | **Dado** a migração 009 sobre banco com dados, **quando** aplicada, **então** nenhum lançamento muda e a versão anterior lê tudo. | D1 | migração |
| CA-D13 | **Dado** o usuário A com divisões, **quando** B tenta ler, editar ou desfazer, **então** 404 igual ao inexistente. | D1 | isolamento |
| CA-D14 | **Dado** a exportação e a exclusão da conta, **quando** executadas, **então** a exportação traz `divisoes` e a exclusão remove as linhas. | D4 | integração |
| CA-D15 | **Dado** o formulário, **quando** o usuário divide, desfaz e salva, **então** os estados vazio, carregando e erro existem e o fluxo funciona em 390×844 com axe sem violações graves. | D3 | web + e2e |

## 9. Fora do escopo

- Divisão de `ESTORNO`, `RECEITA` e `APORTE_RESERVA` (RN-DIV-06).
- Divisão automática por regra ("sempre metade com fulano").
- Divisão retroativa em lote.

## Achados da revisão (T2-O1), a resolver ao abrir a T2-O3

- CA-D03 (diferença máxima de 1 centavo) contradiz a RN-DIV-02 (resto inteiro ao principal): decidir na Q-1 e alinhar os dois; dizer se o servidor ou o cliente calcula a divisão igual.
- Estorno de lançamento dividido (RN-ARE-02, RN-DIV-06, Q-5): sem regra proporcional o terceiro continua devendo a parte; bloquear o estorno ou definir a regra, com CA.
- Faltam CA para `DIVISAO_MINIMO_DOIS`, responsável inativo (Q-7), RN-DIV-04 e para o responsável principal estar ou não entre as partes.
- Q-3 pede confirmação que a RN-LAN-08 não cobre (responsável): emendar a RN-LAN-08 ou descartar a confirmação.
- RN-ISO-02: avaliar FK composta ou `CHECK` em `lancamento_divisao` e testar na migração 009.
