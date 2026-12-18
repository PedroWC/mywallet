# ADR-14: Fila offline de lançamentos no aparelho

- **Status:** Aceito
- **Data:** 2026-12-17
- **Substitui:** ADR-08
- **Relacionados:** RF-LAN-13, ADR-03, ADR-09, RN-USR-11, `docs/superpowers/specs/2026-12-17-lancamento-offline-design.md`

## Contexto

O uso principal é registrar um gasto no celular na hora em que ele acontece, muitas vezes sem rede. O ADR-08 deixou o modo offline fora do MVP: sem rede, o lançamento não era gravado e o gasto se perdia ou era esquecido. O `POST /lancamentos` já aceita `Idempotency-Key` (válida por 30 dias), e a competência é calculada pela data do lançamento e pelo meio de pagamento, não pelo instante do envio; enfileirar não muda o resultado.

## Decisão

Com o app **já aberto** e sem rede, o usuário lança um gasto **avulso novo**, que fica numa fila em IndexedDB (API nativa, sem dependência nova) e é enviado sozinho quando a rede volta.

- Cada item guarda o corpo do `POST` e uma `Idempotency-Key` fixa; o reenvio nunca a renova.
- Envio em série, por ordem de criação, no evento `online`, ao voltar ao primeiro plano e ao abrir o app autenticado, com espera crescente em caso de falha de rede, 429 ou 5xx. Uma trava (`navigator.locks`) evita duas abas enviando a mesma fila.
- Item recusado pelo servidor (duplicidade, cadastro inativo, dado inválido) vira "precisa de atenção" e não trava os demais.
- Fila e cópia local dos cadastros são separadas por `usuarioId`. Sessão expirada não apaga nada; logout manual e exclusão de conta apagam, com confirmação se houver itens pendentes.
- Limites: 50 itens; aviso aos 25 dias (a chave expira em 30).
- Pré-requisito no servidor: tolerância de 20 s ao reuso do refresh token (RN-USR-11), para que uma resposta de renovação perdida na volta da rede não derrube a sessão.

Fora do escopo: abrir o app do zero sem rede, Background Sync, editar, excluir, classificar, fixos, parcelas e conferência sem rede.

## Alternativas consideradas

- **A. Fila do TanStack Query com persistência:** grava o cache inteiro de consultas no aparelho e dificulta mostrar, editar e descartar itens e tratar duplicidade.
- **B. Fila própria em IndexedDB (escolhida):** só o necessário no aparelho, estado explícito por item, sem dependência nova.
- **C. Service worker com Background Sync:** sem suporte no Safari do iPhone e sem credencial no service worker (o access token fica só em memória, ADR-09).

## Consequências

**Boas**

- O gasto registrado na rua não se perde; o envio é seguro por idempotência.
- O usuário vê sempre o que está pendente e o que precisa de atenção.

**Custos e riscos**

- **Dado financeiro sem criptografia no aparelho** (descrição, valor, data) enquanto o item não for enviado. Mitigação: só o necessário, separado por usuário, apagado no logout manual e na exclusão da conta.
- A chave de idempotência expira em 30 dias: item parado há mais de 25 dias recebe aviso, pois depois disso um reenvio deixaria de ser seguro.
- Janela de 20 s no refresh: um token roubado reapresentado nesse intervalo também recebe sessão (risco aceito, `.claude/plano/decisoes.md`).
- Editar o corpo de um item cujo primeiro `POST` já chegou ao servidor (resposta perdida) mantém a chave e o servidor responde `IDEMPOTENCIA_CONFLITO`: o item vira "precisa de atenção" e o lançamento original já está gravado. Caminho do usuário: descartar o item e conferir a lista. Gerar chave nova não é seguro, pois não se sabe se o original chegou.
- Abrir o app sem rede continua impossível; o IndexedDB só é exercitado no e2e.

## Evidência no código

- `apps/web/src/lib/fila-offline/`
- `apps/web/src/features/lancamentos/ProvedorFilaOffline.tsx`
- `apps/api/src/modules/identity/application/renovar-sessao.ts`
