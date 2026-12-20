# Melhorias implementadas

Histórico do que foi **adicionado ou corrigido**, organizado por temporada e onda. É o único lugar onde uma melhoria concluída fica registrada em detalhe. O que ainda está planejado ou pendente vive em [`melhorias.md`](melhorias.md).

## Nomenclatura

- **Temporada (T1, T2, …)**: um ciclo de melhorias com tema próprio e um conjunto de ondas. Só uma temporada está ativa por vez.
- **Onda (T2-O3)**: um grupo de itens entregues juntos, com spec, plano e fechamento próprios. O identificador é `T<temporada>-O<onda>`.
- **Item**: um achado (`M-`, `E-`, `O-`, `C-`) ou uma funcionalidade (`F7`, `#10`, `A1`, `B2`…), com o identificador original da sua origem.
- As regras completas de manutenção estão em `.claude/rules/temporadas-e-ondas.md`.

## Como registrar uma entrega

Ao concluir um item, **mova** o texto de `melhorias.md` para cá (não copie), sob a onda correspondente, com: o que mudou para o usuário ou para a operação, IDs de origem (RF-, RN-, ADR-, D-), migração criada, PRs e documentos atualizados. Use a skill `fechar-onda` no fim de cada onda.

## Índice

| Temporada | Tema | Período | Situação |
|---|---|---|---|
| T1 | Robustez, operação e produto pessoal | 2026-12-17 a 2026-12-19 | Encerrada, com pendências transferidas para a T2 |
| T2 | Aprofundar o produto e abrir para o público | a partir de 2026-12-19 | Planejada (ver `melhorias.md`) |

---

# Temporada 1: robustez, operação e produto pessoal

Origem: revisão de código de 2026-12-17 sobre a branch `feat/design-pulso`, que não encontrou falha crítica nem vazamento entre usuários. Os achados eram de operação ao longo do tempo, de robustez em borda e de política de login. Na T1 as ondas eram numeradas simplesmente 1 a 5.

## Antes das ondas (já entregue quando a revisão começou)

- **M-03, janela de reuso do refresh token** (RN-USR-11, PR #14): reapresentar o mesmo token em até 20 s do consumo reemite a sessão em vez de revogar a família. Corrida entre abas e resposta perdida em rede ruim não derrubam mais o login.
- **Funcionalidade 1, lançamento offline** (ADR-14, RF-LAN-13, HU-28..30, PR #15): fila em IndexedDB, reenvio com a mesma chave de idempotência e selo de "pendente de envio".
- **Token de API para agente externo** (ADR-15, RF-AUT-09, RN-USR-13, PRs #16 e #22): token `ext_...` de escopo mínimo, rotas `POST /agente/lancamentos` e `GET /agente/cadastros`, limites por papel e ajuste por usuário pelo admin. Migrações 002 e 003.

## T1-O1: robustez sem migração (2026-12-18)

- **M-01** (PR #18): o expurgo diário (`expurgo.ts`) passou a apagar `refresh_token` e `reset_senha_token` vencidos há mais de 7 dias, convites nunca aceitos vencidos há mais de 30 dias e auditoria de falha de login com mais de 90 dias, em lotes. Retenção em `docs/operacao.md`.
- **M-02** (PR #18): linha de fatura com descrição só de símbolos deixou de causar 500; vira "sem descricao" (`normalizarDescricaoParaGravar`) e a conferência mostra a descrição original.
- **M-04** (PR #18): violação de constraint `23xxx` responde `422 DADO_INCONSISTENTE`, sem texto do banco.
- **E-01, E-02, E-03, O-01** (PR #19): erro do pool do PostgreSQL vai ao log em `warn`; handlers de `uncaughtException` e `unhandledRejection` (`infra/processo.ts`) registram `fatal` e encerram com código 1; em 5xx a tela mostra "Código: <request_id>"; a linha de requisição leva `usuario_id`.
- **M-08** (PR #20): `staleTime` de 30 s por padrão e `retry` que não repete 4xx (`app/cliente-query.ts`); a conferência de fatura segue com `staleTime` 0.

## T1-O2: operação e visibilidade (2026-12-18)

- **M-05** (PR #24, #25, #26 e #29): deploy com volta automática para a imagem anterior, imagens publicadas no GHCR, backup com cópia externa opcional, teste de restauração e instruções em `docs/operacao.md`.
- **M-14** (PR #28, migração 004): reporte de erros do cliente. Tabela `erro_cliente`, `POST /api/v1/erros-cliente` público com limite de taxa, `ErrorBoundary` com tela em pt-BR, fila no `localStorage` com reenvio e expurgo de 30 dias.
- **O-02** (PR #28): uma linha `info` por caso de uso (nome, usuário, resultado, duração), sem valores nem texto livre.
- **O-03** (PR #28): log `warn` de consulta lenta, com limite configurável, para decidir M-09, M-11 e M-12 com medida.
- Spec e plano em `docs/superpowers/specs/2026-12-18-onda-2-operacao-visibilidade-design.md` e `docs/superpowers/plans/2026-12-18-onda-2-operacao-visibilidade.md`.

## T1-O3: descartada (decisão do autor, 2026-12-19)

Continha só a funcionalidade 7 F1 (rótulo "Fatura de novembro"). **Não foi feita.** A spec ficou desatualizada com o D-09: com `INICIO_CICLO` a competência já é o mês que o autor chama de fatura, então "rótulo = competência − 1" e os CA-12 a CA-15 (`spec-lancamentos-por-tipo.md`, seção 5) deixaram de valer. Se voltar, essa seção precisa ser reescrita antes do código. As fatias F2 a F5 da funcionalidade 7 não dependiam da F1 e foram para a T2.

## T1-O4: funcionalidades com migração (parcial, 2026-12-18 e 2026-12-19)

- **Funcionalidade 8, estatísticas do veículo** (`spec-estatisticas-veiculo.md`, migração 005): cadastro de veículo (F1), registro de abastecimento na API e na interface (F2), cálculo de consumo e tela (F3) e agente com abastecimento e veículos nos cadastros (F5). A F4 existe só com o consumo.
- **D-09, convenção de competência do cartão** (RN-LAN-03, PR #31, migração 006): fora do plano original. O padrão passa a ser o mês em que o ciclo começa (`INICIO_CICLO`; fecha dia 2, de 03/12 a 02/01 é dezembro), com `FIM_CICLO` como opção em Configurações. Lançamentos já gravados não são recalculados.

## T1-O5: o que já saiu (parcial, 2026-12-18)

- **Funcionalidade 9, layout de desktop** (ADR-17, `spec-layout-desktop.md`, PR #30): trilho lateral a partir de 1024 px, Mês em colunas com dia clicável, tabela de lançamentos com edição direta e painel operacional do administrador, só com métrica sem dado financeiro (D-04). Ficam de fora 5xx, latência e estado do backup, que dependem de registro persistido.
- **C-03, componente `ConfirmarAcao`**: criado e `ConfirmarExclusao` migrado (primeira tela).

## Pendências transferidas da T1 para a T2

Itens da T1 que não foram feitos e seguem em [`melhorias.md`](melhorias.md): M-06, M-07, M-10, M-13 (só registrar a premissa), restante do C-03, pendências do token de API, funcionalidade 7 F2 a F5, e, condicionais a medida, M-09, M-11 e M-12. Sem onda definida: C-01, C-02, funcionalidades 3 e 4, F4 da funcionalidade 8 além do consumo e a verificação de UX de `decisoes.md:117`.
