# ADR-03: Representar dinheiro em centavos inteiros

- **Status:** Aceito
- **Data:** 2026-12-07 (registro retroativo, escrito em 2026-12-15)
- **Relacionados:** ADR-02, RNF-19

## Contexto

O sistema soma, divide em parcelas e compara valores de fatura com lançamentos. Ponto flutuante acumula erro (0,1 + 0,2 ≠ 0,3) e uma diferença de um centavo faria a conferência da fatura falhar.

## Decisão

No domínio e na API o dinheiro é `Centavos`, um inteiro (`1590` = R$ 15,90). A conversão de e para `numeric(14,2)` acontece só no mapeador do repositório. O valor de um lançamento é um inteiro entre 1 e o máximo seguro (RN-LAN-01).

## Alternativas consideradas

- **`number` decimal (ponto flutuante):** simples, mas inexato.
- **`decimal.js` ou `BigInt` de precisão fixa:** exato, mas pesado para uma aritmética que só precisa de soma, subtração e divisão inteira.

## Consequências

**Boas**

- Aritmética exata e barata, com teste de ida e volta sobre 1.000 inteiros aleatórios.
- O contrato da API não depende de formatação nem de locale.

**Custos e riscos**

- Todo valor de entrada precisa ser convertido na borda (formulário, CSV, PDF, planilha).
- Percentuais (meta da reserva, 50/30/20) exigem arredondamento explícito na conta.
- O inteiro do JavaScript é seguro até 2^53; está longe do teto de qualquer orçamento pessoal.

## Evidência no código

- `apps/api/src/shared-kernel/money.ts` e `packages/shared/src/dinheiro.ts`
- `db/migrations/001_schema.sql` (`numeric(14,2)`)
- `apps/api/src/shared-kernel/money.test.ts` (ida e volta com inteiros aleatórios)
