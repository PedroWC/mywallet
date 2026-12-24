# ADR-15: Token de API de poder mínimo para um agente externo

- **Status:** Aceito
- **Data:** 2026-12-17
- **Relacionados:** RF-AUT-09, RN-USR-13, ADR-09, ADR-07, RNF-03, RNF-05, `docs/melhorias.md` (funcionalidade 6)

## Contexto

O dono quer que um assistente externo (o Claude no terminal, depois um bot) registre lançamentos a partir de texto, foto ou PDF. A API só conhecia uma credencial: o JWT de 15 minutos obtido com e-mail e senha. Entregá-lo ao agente exigiria guardar a senha num arquivo, e o token resultante abre tudo (editar, excluir, exportar, trocar a senha). Uma instrução maliciosa escondida num PDF ou numa foto poderia levar o agente a chamar uma rota destrutiva.

Gravar direto no banco foi descartado: a tabela `lancamento` tem colunas calculadas pela aplicação (competência, `estabelecimento_normalizado`, vínculo com fatura) e o usuário do app tem permissão ampla.

## Decisão

Um **token de API** separado do JWT, com poder mínimo e revogável:

- Token opaco `ext_<43 caracteres base64url>`, gerado no servidor. O banco guarda só o SHA-256 (`token_api.token_hash`, RNF-03). O claro aparece **uma única vez**, na criação.
- Validade obrigatória de 1 a 365 dias, escopos de uma lista fechada (`lancamentos:criar`, `cadastros:ler`) e revogação imediata.
- **Segurança por estrutura, não por lista de exceções:** o middleware `autenticar` (JWT) recusa `ext_`, então o token não abre nenhuma rota existente. Só as rotas novas de `/api/v1/agente/*` usam o middleware `autenticarToken(escopo)`. Uma rota futura que esqueça de declarar o escopo fica inacessível ao token.
- `POST /agente/lancamentos` reaproveita o caso de uso `CriarLancamento` (regras, competência, idempotência, duplicidade, isolamento por `usuario_id` do token). `GET /agente/cadastros` devolve só os cadastros ativos do dono e os padrões do formulário.
- Gerir tokens (`/tokens-api`) exige sessão de pessoa (JWT): um token de API nunca cria, lista nem revoga tokens.
- Limites próprios por token (padrão por papel: usuário 20 por minuto e 300 por dia; administrador 100 por minuto e 1000 por dia; ajuste individual pelo admin, migração 003) e por IP antes de consultar o banco (300 por 15 minutos), sem gastar a cota do JWT do usuário.
- **Plano (T2-O7, RN-FUN-01):** se o plano do dono não inclui `tokenApi`, o token recebe 403 `FUNCIONALIDADE_NAO_INCLUIDA`, conferido depois do escopo, sem ser revogado; listar e revogar continuam. Falha ao consultar o plano vira 500, nunca liberação.
- O lançamento entra valendo (sem etapa de aprovação) e leva `lancamento.origem = 'AGENTE'`, para o dono filtrar (`GET /lancamentos?origem=AGENTE`) e revisar.
- **Revogação automática:** bloquear o usuário e redefinir a senha pelo link de recuperação revogam todos os seus tokens de API (conta possivelmente comprometida); desbloquear não os reativa. Trocar a senha estando logado e "encerrar outras sessões" **não** revogam: o dono criou o token de propósito e pode revogá-lo na tela.
- O `autenticar` (JWT) recusa `ext_` de forma explícita, sem depender do verificador de JWT falhar.
- Auditoria de conta: `TOKEN_API_CRIADO` e `TOKEN_API_REVOGADO`, sem o token e sem o nome (texto livre).

## Alternativas consideradas

- **A. Login com e-mail e senha no agente:** não exige código novo, mas dá ao agente poder total e deixa a senha em arquivo. Serve só para protótipo descartável.
- **B. `INSERT` direto no banco por SSH:** ignora competência, normalização e idempotência; um `usuario_id` errado grava na conta errada sem aviso.
- **C. Escopo por lista de rotas permitidas dentro do `autenticar`:** uma rota nova esquecida nasceria acessível ao token. A separação por middleware inverte o padrão: o esquecimento fecha em vez de abrir.
- **D. Lançamento pendente de aprovação:** mais seguro, mas exige estado novo e mexe nos totais; o agente já pede confirmação antes de enviar. Pode vir depois sem mudar o contrato.

## Consequências

**Boas**

- O pior caso de um token vazado é um lançamento errado por vez (até 20 por minuto para usuário comum), corrigível pelo app e rastreável por `origem`.
- Revogar vale na hora; nada de senha em arquivo.
- O mesmo caso de uso atende o app e o agente: nenhuma regra duplicada.

**Custos e riscos**

- Um token vazado cria lançamentos até ser revogado ou expirar. Aceito, pelo limite e pela revogação.
- Os limites ficavam em memória e zeravam a cada deploy; desde a T2-O6 (ADR-19) contam no PostgreSQL.
- `ultimo_uso_em` é gravado no máximo uma vez por minuto, para não escrever a cada requisição.
- O escopo é conferido antes do limite por token: um token válido sem o escopo da rota recebe 403 sem gastar a cota; só o limite por IP o contém.
- A `Idempotency-Key` é por usuário e compartilhada entre app e agente: a mesma chave pelos dois caminhos devolve o lançamento original, com a origem do primeiro.
- O token não entra na exportação dos dados da conta (RF-CFG-02); fica como pendência.
- Nova superfície a manter: tabela, rotas, tela em Ajustes e testes de isolamento e de escopo.

## Evidência no código

- `db/migrations/002_token_api_origem_lancamento.sql`
- `apps/api/src/modules/identity/domain/token-api.ts`
- `apps/api/src/modules/identity/http/autenticar-token.ts`, `rotas-tokens-api.ts`
- `apps/api/src/modules/ledger/http/rotas-agente.ts`
- `apps/web/src/features/configuracoes/SecaoAcessoAgentes.tsx`
