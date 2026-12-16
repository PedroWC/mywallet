# ADR-04: Gerar todas as parcelas no momento da compra

- **Status:** Aceito
- **Data:** 2026-12-07 (registro retroativo, escrito em 2026-12-15)
- **Relacionados:** ADR-01, RN-PAR-03, HU-15

## Contexto

Uma compra parcelada precisa aparecer nos meses futuros: no resumo, na projeção "a vencer" e na conferência de cada fatura. Gerar a parcela só quando o mês chega tornaria essas consultas dependentes de um job.

## Decisão

Criar o parcelamento grava de uma vez o registro do parcelamento (com o valor da parcela) e um lançamento por parcela, cada um na competência correta. Cancelar remove as parcelas futuras ainda não conferidas; as conferidas permanecem (RN-PAR-03). Um índice único (`parcelamento_id`, `parcela_numero`) impede parcela repetida. O total vai de 2 a 120 parcelas.

## Alternativas consideradas

- **Gerar mês a mês por job:** menos linhas no banco, mas consultas e projeções ficam incompletas se o job falhar, e a conferência da fatura não acharia o lançamento da parcela.

## Consequências

**Boas**

- Projeção e relatórios são consultas simples sobre `lancamento`.
- A conferência da fatura casa a parcela com um lançamento já existente.
- Sem job que possa falhar.

**Custos e riscos**

- Editar a compra reescreve as parcelas, mas só as futuras, ainda não conferidas e fora de fatura fechada (RN-PAR-04, RN-LAN-09); as demais ficam como estão.
- Até 120 linhas por compra.

## Evidência no código

- `apps/api/src/modules/ledger/application/criar-parcelamento.ts` e `cancelar-parcelamento.ts`
- `db/migrations/001_schema.sql` (`parcelamento`, `ux_lanc_parcela`, `ck_parc_total`)
