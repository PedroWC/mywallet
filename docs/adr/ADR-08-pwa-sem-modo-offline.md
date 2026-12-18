# ADR-08: PWA instalável, sem modo offline no MVP

- **Status:** Substituído por ADR-14 (a fila offline de lançamentos)
- **Data:** 2026-12-07 (registro retroativo, escrito em 2026-12-15)
- **Relacionados:** RF-LAN-13, `docs/06-arquitetura.md` §2

## Contexto

O uso principal é lançar um gasto no celular. Instalar como app melhora o acesso, mas trabalhar offline exige fila de escritas, resolução de conflito e idempotência em tudo.

## Decisão

O app é um PWA (`vite-plugin-pwa`, Workbox) que instala na tela inicial e faz cache dos ativos estáticos. **Sem** fila offline: sem rede, o lançamento não é gravado. O `POST` de lançamento já aceita `Idempotency-Key`, que seria necessário para reenviar escritas com segurança num modo offline futuro.

## Alternativas consideradas

- **Offline com fila e sincronização:** melhor experiência sem rede, mas conflitos de edição e de competência calculada no servidor aumentam muito a complexidade.

## Consequências

**Boas**

- Escopo menor e comportamento previsível.
- Instalação sem loja de aplicativos.

**Custos e riscos**

- Sem rede, não há lançamento. É a limitação mais visível para quem usa o app na rua.

## Evidência no código

- `apps/web/vite.config.ts` (`VitePWA`)
- `apps/api/src/modules/ledger/http/rotas.ts` (`Idempotency-Key`)
