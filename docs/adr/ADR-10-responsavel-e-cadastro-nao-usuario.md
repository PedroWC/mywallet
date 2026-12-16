# ADR-10: Responsável é um cadastro, não um usuário

- **Status:** Aceito
- **Data:** 2026-12-07 (registro retroativo, escrito em 2026-12-15)
- **Relacionados:** D-01, D-02, ADR-07

## Contexto

Quem gastou (a pessoa) e o que foi usado para pagar (o cartão ou o Pix) eram misturados numa coluna da planilha. Além disso, várias pessoas da casa aparecem nos gastos, mas só uma tem conta no app.

## Decisão

`responsavel` é um cadastro do usuário (nome, titular, ativo), **sem login**. Meio de pagamento e responsável são campos independentes no lançamento. Existe sempre um titular por usuário. O saldo "a receber" por responsável é calculado sobre os lançamentos dele, com acertos registrados à parte.

## Alternativas consideradas

- **Responsável com login próprio:** permitiria cada pessoa lançar os próprios gastos, mas multiplica o isolamento, os convites e as permissões, sem necessidade no escopo.

## Consequências

**Boas**

- Escopo e superfície de segurança menores.
- O modelo cobre o caso real: uma pessoa registra gastos de várias.

**Custos e riscos**

- Quem deve não consegue ver a própria conta; o usuário envia o resumo (há um texto pronto para copiar).
- Se um dia responsáveis precisarem de login, será uma mudança de modelo, não só de tela.

## Evidência no código

- `db/migrations/001_schema.sql` (`responsavel`, `ux_responsavel_titular`)
- `apps/api/src/modules/settlement/`
