# ADR-21: Papéis administrativos com permissões fixas no código

- **Status:** Aceito
- **Data:** 2026-12-24
- **Relacionados:** D-14, D-04, D-11, D-13, RN-PAP-01..06, RN-USR-07, RN-USR-08, ADR-07, ADR-09, ADR-15

## Contexto

Com cadastro público e cobrança, alguém além do dono vai atender contas ou cuidar dos pagamentos. Até aqui só existia `ADMIN`: dar acesso a uma tarefa dava acesso a tudo, inclusive a excluir contas e mudar papéis.

## Decisão

1. **Dois papéis novos**, `SUPORTE` e `FINANCEIRO`, ao lado de `ADMIN` e `USER`. Um papel por conta.
2. **Tabela fixa de permissões** em `packages/shared/src/identity/permissoes.ts`. A API decide com ela; a interface a usa só para não oferecer o que seria recusado.
3. **Duas conferências.** A guarda das rotas `/admin` exige a permissão da rota antes de ler o corpo, e o caso de uso exige a mesma permissão de novo. Rota não declarada exige `SISTEMA`, que é só do `ADMIN`: esquecer de declarar fecha.
4. **Só o `ADMIN` age sobre conta que não seja `USER`** (RN-PAP-02), no atendimento e no pagamento manual. A conferência usa o papel do alvo já travado na transação.
5. **O link de redefinição só volta para o `ADMIN`** (RN-PAP-03). Quem tem o link entra na conta e lê as finanças dela, o que furaria a D-04.
6. **A tabela não dá acesso a dado financeiro de ninguém.** Os casos de uso financeiros continuam sem olhar o papel (ADR-07).

## Alternativas consideradas

- **Permissões configuráveis no banco:** mais flexível, mas pede tela, auditoria e testes de combinações que ninguém pediu. Trocar a tabela por outra no banco depois não muda as rotas.
- **Vários papéis por conta:** quem precisa dos dois é `ADMIN`.
- **Suporte vê o link, como o `ADMIN`:** funcionaria sem SMTP, mas permitiria entrar em qualquer conta comum.
- **Papel dentro do JWT:** a mudança só valeria no próximo token. O papel é lido do banco a cada requisição (RN-PAP-05).

## Consequências

**Boas**

- Uma conta de suporte roubada não alcança administradores, não troca papéis e não lê finanças.
- A matriz papel × rota é testada por inteiro, e uma rota `/admin` nova sem linha no teste quebra a suíte.

**Custos e riscos**

- O suporte depende de SMTP: sem ele, a redefinição responde `EMAIL_NAO_CONFIGURADO`.
- Mudar o que um papel pode fazer exige deploy.
- O `FINANCEIRO` escolhe o plano do pagamento manual pela tabela pública (`GET /planos`), que fica vazia com a venda desligada; nesse caso só o `ADMIN` registra pela tela.
- A versão anterior da API não conhece os papéis novos: antes de voltar, rebaixe-os (`docs/operacao.md`).

## Evidência no código

- `apps/api/src/application/permissoes.ts` e `apps/api/src/modules/identity/http/permissao-da-rota.ts`
- `apps/api/test/integracao/identity/papeis.int.test.ts` e `admin.int.test.ts` (CA-P01 a CA-P05, CA-P08)
- `db/migrations/017_papeis.sql`
