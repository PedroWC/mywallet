# ADR-01: Adotar um monólito modular

- **Status:** Aceito
- **Data:** 2026-12-07 (registro retroativo, escrito em 2026-12-15)
- **Relacionados:** ADR-02, ADR-11, `docs/06-arquitetura.md` §3 e §4

## Contexto

O Extrato é mantido por uma pessoa, usa um único banco e roda numa instância (família ou poucos usuários). O domínio tem sete áreas com vocabulário próprio: identidade, cadastros, lançamentos, orçamento, fatura, acertos e importação. Separar em serviços traria rede, versões e implantação independentes sem nenhum ganho de escala que o projeto precise.

## Decisão

Um processo, um banco e sete módulos (`identity`, `registry`, `ledger`, `budget`, `statement`, `settlement`, `importing`), cada um com `domain`, `application`, `infra` e `http`. Um módulo só fala com outro por portas da camada de aplicação (ex.: `statement` usa o `LancamentoGateway` do `ledger`). A dependência é `http → application → domain` e `infra → domain`; o domínio só importa do `shared-kernel`. A raiz de composição liga os módulos.

## Alternativas consideradas

- **Microsserviços:** isolam implantação e escala, mas custam operação, consistência entre bancos e tráfego de rede. Fora de proporção para uma pessoa e uma instância.
- **Monólito sem módulos (camadas globais):** mais simples no começo, mas mistura regras de áreas diferentes e dificulta separar depois.

## Consequências

**Boas**

- Uma transação cobre um caso de uso inteiro, mesmo quando ele toca mais de um módulo.
- Implantação simples (`docker compose up`).
- Os limites entre módulos já estão traçados: se um dia houver motivo para separar `statement`, a fronteira existe.

**Custos e riscos**

- Os limites são convenção, não barreira física: nada impede um import indevido além da revisão e dos testes.
- Um módulo lento ou instável afeta o processo inteiro.
- A raiz de composição (`composicao.ts`) conhece todos os módulos e cresce com eles.

## Evidência no código

- `apps/api/src/modules/*/{domain,application,infra,http}/`
- `apps/api/src/composicao.ts` (liga os módulos por portas)
- `docs/06-arquitetura.md` §3 e §4
