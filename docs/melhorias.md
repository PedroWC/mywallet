# Melhorias planejadas

**Estado atual:** Temporada 2 · Onda 1 (T2-O1) · status: em andamento

Este arquivo contém **só** o que está planejado na temporada atual (T2) e o que ficou pendente da anterior (T1). Tudo que já foi entregue está em [`melhorias-implementadas.md`](melhorias-implementadas.md). Ao concluir um item, ele sai daqui e entra lá (skill `fechar-onda`). As regras de manutenção estão em `.claude/rules/temporadas-e-ondas.md`.

## Como ler

- **Temporada** (T1, T2…): ciclo com tema próprio. **Onda** (`T2-O3`): grupo de itens entregue junto, com spec, plano e fechamento.
- **Confirmado**: li o código e o caminho de execução está descrito. **A verificar**: depende de dado, volume ou ambiente que não medi.
- **Esforço**: P (até meio dia), M (1 a 3 dias), G (mais de 3 dias). Estimativas com a premissa de uma pessoa desenvolvendo.
- Migrações: a 006 é a última aplicada. A numeração abaixo (007 em diante) é provisória e segue a ordem de execução.

---

# Temporada 2: aprofundar o produto e abrir para o público

Dois objetivos: (1) melhorar o que o autor usa todo dia (visão do dinheiro, divisão de gastos, etiquetas) e fechar as pendências da T1; (2) preparar a abertura para pessoas fora do círculo do autor, com cadastro, planos com limites reais, cobrança e administração de contas.

## Princípios da ordem

1. **Segurança antes de exposição.** M-06 e M-07 deixam de ser risco baixo com cadastro aberto.
2. **Cota como ponto único antes da abertura.** O `GuardaDeCota` entra depois das funcionalidades do núcleo de lançamento, mas antes de qualquer cadastro externo.
3. **Núcleo do lançamento em sequência, nunca em paralelo:** funcionalidade 7, depois divisão (#10), depois etiquetas (#8). Todas mexem em `lancamento`, `budget` e `settlement`.
4. **Validar antes de integrar:** Pix manual (C3) antes do gateway (C1).
5. **Abrir com o cadastro `fechado` por padrão.**
6. **Uma onda por vez.** Ao cortar escopo, tirar item, não acrescentar gente nem prazo.

## Ondas da T2

| Onda | Tema | Itens | Esforço | Migração |
|---|---|---|---|---|
| **T2-O1** | Fechamento e segurança | M-07, M-10, M-06, M-13 (premissa), restante do C-03, pendências do token de API, #4 modo discreto, Q1 gates de CI, specs da #10 e de planos, limpeza documental | 4 a 7 dias | 007 |
| **T2-O2** | Visão do dinheiro, sem migração | #2 projeção, #3 categorias ao longo do ano, #5 sugestão de "virar fixo"; M-09, M-11, M-12 só se o O-03 mostrar número ruim | 5 a 9 dias | não |
| **T2-O3** | Núcleo do lançamento | Funcionalidade 7 F2 a F5, depois #10 divisão, depois #8 etiquetas | 3 a 5 semanas | 008, 009, 010 |
| **T2-O4** | Fundação de plataforma | E1 e-mail obrigatório, B1 planos, B2 cotas, D2 lista de usuários com plano, D4 auditoria ampliada | 2 a 3 semanas | 011 |
| **T2-O5** | Abertura controlada | A2, A3, A4, A5, A1, E2, E4; beta fechado com poucos convidados | 2 a 3 semanas | 012 |
| **T2-O6** | Cobrança | C3, B6, B3, B4, B5; depois C1, C2, C4 | 3 a 5 semanas | 013 |
| **T2-O7** | Administração madura | D1, D3, D5 (se decidido), C5 (se houver decisão fiscal) | 1 a 3 semanas | 014 |

Alternativa a considerar: se a #10 for mais urgente que a visão do dinheiro, a T2-O3 pode vir antes da T2-O2. O custo é que a #10 só passa pelo `GuardaDeCota` depois.

## Pré-requisitos e relações

```
T2-O1 (M-06, M-07, gates de CI, specs) ─────────────────────┐
T2-O2 independente                                           │
T2-O3: F7 → #10 → #8        (F7 antes: aporte sem meio e validação por tipo)
T2-O3 ──► T2-O4: cota vale para os casos de uso novos
T2-O4 (B1, B2, E1, D4) ──► T2-O5 (A1..A5, E2, E4) ──► T2-O6 (C3 → C1)
T2-O6 (B5) ──► C4 inadimplência
Decisão fiscal ──► C5      Decisão sobre D-04 ──► D5
```

- A1 exige E1 (sem e-mail confiável não há verificação) e A4 e A5 (nunca abrir sem proteção contra abuso e sem termos).
- B2 exige B1 e a decisão do que cada plano limita. B5 exige B1 e C3. C1 exige ADR, sandbox do gateway e C3 já validado.
- D2 exige B1. D3 exige dados de assinatura e cobrança. E2 só é obrigatório com mais de uma instância.

## Custo e impacto (escala de 1 a 5)

| Item | Impacto | Custo | Destrava |
|---|---|---|---|
| M-06, M-07 | 3 | 2 | abertura |
| #4 modo discreto | 2 | 1 | nada |
| #2, #3 | 4 | 3 | #3 prepara o teto por categoria |
| #5 | 3 | 3 | nada |
| Funcionalidade 7 F2 a F5 | 3 | 3 | reduz o risco da #10 |
| **#10 divisão** | **5 (pedida pelo autor)** | **5** | nada |
| #8 etiquetas | 3 | 3 | nada |
| B1 + B2 | 5 | 4 | toda a abertura |
| E1 | 4 | 2 | A1 e avisos de cobrança |
| A1 a A5 | 5 | 3 | cobrança |
| C3 | 4 | 2 | validar preço |
| C1 | 5 | 5 | receita automática |
| D1, D3, D5 | 2 a 3 | 3 | nada |

## Decisões a tomar antes do código

1. Revogar D-05 e RN-USR-01 (cadastro público) e escolher o modo de entrada: fechado, lista de espera ou aberto (A2).
2. O que cada plano limita (B2 e B3) e se existe plano gratuito ou só período de teste.
3. Gateway de pagamento (C1) e se a cobrança começa por Pix manual (C3).
4. Entidade fiscal (MEI ou empresa), que define recibo e nota (C5).
5. Ao estourar a cota ou vencer a assinatura: recomendação de passar a **somente leitura**, com consulta e exportação preservadas, e nunca apagar dado.
6. Acesso de suporte (D5): só entra se o autor aceitar uma exceção controlada à D-04, com consentimento do usuário.

**Restrições que continuam valendo:** o administrador não vê dado financeiro de outros usuários (D-04, RN-USR-08); isolamento por `usuario_id`; PDF só em memória (D-06); nenhum dado de cartão de pagamento passa pelo servidor; dado do usuário nunca é apagado por inadimplência.

## Ritual de abertura de cada onda

Executar a skill `abrir-onda`. Em resumo: conferir a onda anterior (CI verde, deploy verificado, critérios com teste, CHANGELOG e `melhorias-implementadas.md` atualizados), conferir pré-requisitos, fechar decisões em aberto como D- ou ADR, escrever critérios de aceitação com ID, spec, plano em PRs pequenos, migração compatível com a versão anterior, TDD, revisão com os agentes `revisor-*` e fechamento com `fechar-onda`.

## Cobertura mínima de testes e CI

Os mínimos estão em `.claude/rules/testes.md` (seção "Cobertura mínima por onda"). Estado do CI em 2026-12-19: `bun audit`, lint, typecheck, testes de unidade e integração, build e bundle do web, Lighthouse e e2e. Não há limiar de cobertura imposto, embora o RNF-25 peça 80% em domínio e aplicação. O item **Q1** da T2-O1 fecha essa lacuna.

---

## T2-O1: fechamento e segurança — em andamento

Spec: `docs/superpowers/specs/2026-12-19-t2-o1-fechamento-e-seguranca-design.md`. Plano: `docs/superpowers/plans/2026-12-19-t2-o1.md`. Decisões da abertura: M-06 por atraso progressivo (D-10), versão v2.0.0 no fecho da T1, todos os gates de Q1.

Reúne as pendências da T1 que precisam estar prontas antes da abertura, mais a spec dos dois maiores itens seguintes. Pré-requisito de tudo que vem depois: **M-06 e M-07** (E3 da abertura).

| Item | Descrição | Esforço |
|---|---|---|
| M-07 | `tokens_validos_apos` em `usuario` | P a M |
| M-10 | Índices de auditoria | P |
| M-06 | Decisão e código do bloqueio de conta | M |
| M-13 | Registrar a premissa em `docs/06-arquitetura.md` | P |
| C-03 | Migrar as telas restantes para `ConfirmarAcao` | M |
| Token de API | Exportação dos tokens e testes extras | P a M |
| #4 | Modo discreto | P |
| Q1 | Gates de CI: limiar de cobertura, varredura de segredos, checagem do OpenAPI, teste de migração, varredura de isolamento em todas as rotas, proteção de branch | M |
| Specs | Spec da #10 (divisão) e spec de planos (B1 e B2), com critérios de aceitação | M |
| Limpeza | Reescrever ou arquivar a seção 5 e os CA-12 a CA-15 de `spec-lancamentos-por-tipo.md`; promover o CHANGELOG `[Não lançado]` a versão (fecho da T1) | P |

**M-07. Access token vale até 15 min após logout, troca de senha ou encerramento de sessão** (confirmado, prioridade baixa)
- Onde: `identity/http/autenticar.ts:29-32`, `identity/infra/jwt-jose.ts:6`. O `jti` é emitido e verificado, mas não é consultado.
- Solução: coluna `tokens_validos_apos timestamptz` em `usuario`, atualizada nessas operações. `consultar-acesso.ts` já faz um `SELECT` por requisição, então basta comparar o campo com o `iat`.
- Migração 007, junto com M-10.

**M-10. Consultas de auditoria sem índice adequado** (confirmado, prioridade baixa)
- Onde: `auditoria-consulta-postgres.ts:30-50` (filtra por `acao`, ordena por `criado_em`) e `auditoria-expurgo-postgres.ts:26-31` (filtra por `alvo_id`).
- Solução: índice parcial `(criado_em DESC) WHERE acao IN (...)` para as ações de conta e `ix_auditoria_alvo (alvo_id)`.

**M-06. Bloqueio por tentativas permite travar a conta de outra pessoa e revela e-mails existentes** (confirmado, prioridade média)
- Onde: `politica-de-login.ts:16-25`, `entrar.ts:48-52` contra `:42-46`, limite por IP em `identity/composicao.ts:70`.
- Problema: 5 senhas erradas bloqueiam a conta por 15 min (RN-USR-10), e o bloqueio responde `LOGIN_BLOQUEADO` antes de checar a senha. Quem conhece o e-mail mantém a vítima bloqueada, e a diferença de resposta confirma que o e-mail tem conta.
- Solução: contar falhas por par (e-mail, IP) com atraso progressivo, ou aceitar o risco e registrar a decisão em `docs/`. Se mantiver o bloqueio, responder igual para e-mail inexistente. Decisão de produto antes do código.
- Teste a prever: resposta para e-mail inexistente contra e-mail bloqueado.

**M-13. Limite de taxa em memória** (`infra/http/limite-de-taxa.ts:14`): reiniciar a API zera os contadores e duas instâncias duplicam o limite. Agora, só registrar a premissa em `docs/06-arquitetura.md`. A migração do contador entra como E2 na T2-O5.

**C-03. Padronizar a confirmação de ações**: faltam migrar para `ConfirmarAcao` `admin/DialogoExcluirUsuario.tsx`, `faturas/ExcluirFatura.tsx`, `faturas/FecharFatura.tsx` (reabrir) e `cadastros/ListaCadastro.tsx`, uma tela por PR.

**Pendências do token de API (ADR-15)**
- Incluir os tokens (sem o segredo) na exportação dos dados da conta (RF-CFG-02).
- Testes: limite diário de 300 e limite por IP; paridade de competência por cartão entre app e agente; CA-13 com meio e responsável inativos; varredura de todas as rotas no CA-07.

**#4. Modo discreto (ocultar valores)**
- Um toque troca os valores por "R$ •••" para abrir o app em público. Envoltório sobre `formatarBRL` no web, escolha guardada no aparelho (localStorage), sem migração.
- Riscos: cobrir toda tela que mostra valor, inclusive gráficos e calendário; leitor de tela não pode anunciar o valor escondido.

## T2-O2: visão do dinheiro, sem migração

**#2. Projeção dos próximos meses ("quanto já está comprometido")**
- Valor: responder, de 3 a 12 meses à frente, quanto já está tomado por fixos e parcelas e quanto sobra da receita fixa.
- Encaixe: `ParcelasAVencer` (`ledger/application/parcelas-a-vencer.ts`, RF-PAR-04) hoje só soma parcelas. Falta somar as recorrências ativas ainda não geradas (`valor_padrao`, `inicio_competencia`, `fim_competencia`) e as receitas fixas; `previa-geracao-fixos.ts` já calcula isso para uma competência. Na compra parcelada, a `PreviaParcelamento` mostraria o efeito de cada parcela no que sobra de cada mês. Tela em Parcelas (S-09) ou Mês (S-04).
- Riscos: a competência do cartão segue a convenção do usuário (D-09); fixo de valor variável pede decisão entre valor padrão e último valor; deixar claro que é estimativa.

**#3. Categorias ao longo do ano**
- Valor: mostrar para onde o dinheiro vai mês a mês e se cada categoria cresce. Hoje o total por categoria existe só no resumo do mês (`ResumoMes.porCategoria`); o relatório anual (`budget/domain/relatorio-anual.ts`) só traz receita, despesa, reserva e saldo.
- Encaixe: matriz categoria × mês na tela Anual (S-18), com variação e exportação em `csv-anual.ts`; consulta agregada em SQL no `budget`. Prepara o teto por categoria (funcionalidade 3 do backlog).
- Riscos: respeitar `incluir_terceiros_no_saldo` (RN-ARE-04) e as regras da reserva (RN-RES-03 e 04); p95 abaixo de 300 ms com 20 mil lançamentos por usuário (RNF-12).

**#5. Sugestão de "virar fixo" e aviso de aumento**
- Valor: achar cobranças que se repetem todo mês (mesmo estabelecimento por 3 meses seguidos, valor parecido) que ainda não são fixo, e oferecer cadastrar. Avisar quando um fixo sobe de valor.
- Encaixe: `lancamento.estabelecimento_normalizado` com `ix_lanc_estabelecimento`, `CriarRecorrencia` existente e `PendenciasMes.tsx` para exibir o aviso. Não há detecção de recorrência hoje.
- Riscos: falso positivo (mercado toda semana); definir o limiar de "valor parecido"; não sugerir o que já veio de recorrência (`recorrencia_id`). Sem migração se a dispensa ficar no aparelho; com tabela pequena se ficar no servidor.

**M-09, M-11, M-12: só se o log de consulta lenta (O-03) mostrar número ruim.**
- **M-09**: login mantém conexão e `FOR UPDATE` durante o argon2 (`entrar.ts:41-54`, pool de 10). Medir com `autocannon`, 50 logins simultâneos no mesmo e-mail. Se ruim, verificar a senha fora da transação.
- **M-11**: sugestão de estabelecimento usa `ROW_NUMBER() OVER (PARTITION BY ...)` antes do `LIMIT` (`lancamento-repositorio-postgres.ts:345-373`). `EXPLAIN (ANALYZE, BUFFERS)` com 50 mil lançamentos; se passar de ~50 ms, trocar por `DISTINCT ON` com índice `(usuario_id, estabelecimento_normalizado, criado_em DESC)`.
- **M-12**: listagem de lançamentos faz `COUNT`/`SUM` e `OFFSET` a cada página (`lancamento-repositorio-postgres.ts:322-345`). Só mexer se o `EXPLAIN` mostrar custo relevante.

## T2-O3: núcleo do lançamento

Ordem fixa: F7, depois #10, depois #8. Fazer a validação no servidor (F3 da F7) antes de o banco aceitar meio nulo (F4).

**Funcionalidade 7, F2 a F5** (`spec-lancamentos-por-tipo.md`; responder Q-1 a Q-5 antes; migração 008)
- Cada tipo (`DESPESA`, `RECEITA`, `ESTORNO`, `APORTE_RESERVA`) aceita só os campos que fazem sentido e preenche o resto sozinho.
- Aporte à reserva sem meio de pagamento nem categoria: exige `meio_pagamento_id` nulo e `LEFT JOIN` nas consultas.
- Campo que não se aplica ao tipo é rejeitado com `422` (`LANCAMENTO_CAMPO_NAO_APLICAVEL`). A F1 (rótulo) foi descartada.

**#10. Dividir um lançamento entre responsáveis** (prioridade alta, pedida pelo autor; migração 009; spec na T2-O1)
- Valor: registrar de uma vez uma compra de R$ 100 que é metade do autor e metade de outra pessoa. Hoje cada lançamento tem um só responsável.
- Restrição central: criar dois lançamentos quebra a conferência, porque `fatura_item.lancamento_id` tem `uq_fi_lancamento UNIQUE`. A divisão fica **dentro** de um lançamento, numa tabela-filha por responsável.
- Toca: totais por responsável (RF-MES-04), saldo a receber (RN-ARE-02), `incluir_terceiros_no_saldo` (RN-ARE-04), consultas de `budget` e `settlement`, exportação (RF-CFG-02) e exclusão de conta.
- Perguntas em aberto: arredondamento de centavos (quem fica com o resto, ADR-03); forma de informar (percentual, valor fixo ou partes iguais); como aparece e é editada ou desfeita; o agente pode dividir?; lançamento sem divisão continua valendo como hoje.
- Testes a prever: teste de propriedade (soma das partes igual ao total), isolamento da tabela-filha, conferência com lançamento dividido, saldo a receber com divisão, centavos que não dividem exato. Teste de caracterização das consultas de `budget` e `settlement` antes de mexer.

**#8. Etiquetas (viagem, reforma, aniversário)** (migração 010)
- Valor: somar gastos de um evento que atravessa categorias e meses ("Viagem Bonito: R$ 3.420").
- Encaixe: tabelas `etiqueta` e `lancamento_etiqueta`, ambas com `usuario_id`; filtro na lista de lançamentos (RF-LAN-09), que já mostra o total do filtro; ação "etiquetar" na edição em lote (RF-LAN-11, `BarraEdicaoEmLote.tsx`).
- Perguntas: isolamento nas duas tabelas; exportação e exclusão de conta; o agente pode etiquetar?; uma etiqueta ou várias por lançamento.

## T2-O4: fundação de plataforma (migração 011)

| # | Item | Esforço |
|---|---|---|
| E1 | E-mail transacional obrigatório (SMTP ou serviço): verificação, recuperação de senha e avisos de cobrança; falha de entrega vira alerta | P a M |
| B1 | Catálogo de planos (por exemplo Gratuito, Pessoal, Família) com limites editáveis pelo admin sem deploy. Tabelas `plano` e `assinatura` (usuário, plano, status, vigência). Contas existentes entram num plano "Fundador" sem limite | M |
| B2 | Cotas aplicadas no servidor por um ponto único (`GuardaDeCota`, chamado pelos casos de uso). Candidatas: lançamentos por mês, faturas importadas por mês, meios de pagamento, responsáveis, veículos, recorrências, tokens de API e janela de histórico. Estouro responde `422` com `code` estável (`COTA_EXCEDIDA`) | M a G |
| D2 | Lista de usuários com plano, uso e situação de cobrança, com filtro e busca; altera plano, concede cota extra, estende teste e dá cortesia com motivo registrado | M |
| D4 | Auditoria ampliada: toda mudança de plano, cota e cobrança feita por admin registra autor e motivo | P |

Teste a prever: varredura de todos os casos de uso para garantir que cada um passa pelo `GuardaDeCota`, de modo que um caso novo sem guarda quebre o CI.

## T2-O5: abertura controlada (migração 012)

| # | Item | Esforço |
|---|---|---|
| A2 | Modo de cadastro configurável pelo admin: `fechado` (como hoje), `lista de espera` ou `aberto`, sem novo deploy | P a M |
| A3 | Limite global de usuários configurável pelo admin; ao atingir o teto o cadastro vira lista de espera e o admin libera em lotes | P |
| A4 | Proteção contra abuso no cadastro: CAPTCHA, limite de taxa por IP e por domínio de e-mail, bloqueio de e-mail descartável | M |
| A5 | Termos de uso e política de privacidade com aceite registrado (versão e data) e reaceite quando mudarem (LGPD) | M |
| A1 | Cadastro público com verificação de e-mail: formulário, link de confirmação de uso único, conta criada só depois de confirmar | M |
| E2 | Limite de taxa compartilhado em banco ou Redis (M-13), para valer com mais de uma instância e sobreviver a deploy | M |
| E4 | Backup externo obrigatório e monitoramento com alerta (disponibilidade, fila de e-mail, webhook de pagamento falhando) | M |

Ordem interna: A2, A3, A4, A5, A1. O modo `fechado` é o padrão até tudo estar pronto. Antes de abrir: teste de carga leve com `autocannon` (login simultâneo, p95 de leitura, RNF-12) e um beta fechado com poucos convidados. Não escolhidos por ora: rotina LGPD completa por plano e dimensionamento por plano.

## T2-O6: cobrança (migração 013)

| # | Item | Esforço |
|---|---|---|
| C3 | Pix manual: o admin marca o pagamento como recebido e a vigência é estendida; valida o negócio antes do gateway | P a M |
| B6 | Período de teste (por exemplo 14 dias) e cupom, definidos pelo admin | P a M |
| B3 | Funcionalidades por plano (feature flags): importação de PDF, exportação, token de API e agente, relatório anual, modo 50/30/20 | M |
| B4 | Tela "Meu plano": uso contra o limite, aviso aos 80% e 100%, botão de upgrade | M |
| B5 | Ao estourar ou vencer: somente leitura com carência de N dias; consulta e exportação continuam | M |
| C1 | Cobrança recorrente por gateway com Pix e cartão (Asaas, Mercado Pago, Stripe ou Pagar.me). Checkout hospedado e webhook assinado e idempotente que atualiza a assinatura. Exige ADR | G |
| C2 | Histórico de cobranças, segunda via e cancelamento no próprio app | M |
| C4 | Inadimplência: tentativas, e-mails de aviso, carência e rebaixamento para o plano gratuito (B5) | M |

Testes a prever: webhook com assinatura inválida rejeitada, idempotência por evento, replay e fluxo completo no sandbox do gateway.

## T2-O7: administração madura (migração 014)

| # | Item | Esforço |
|---|---|---|
| D1 | Papéis administrativos separados, por exemplo `SUPORTE` (conta e assinatura, bloqueio, link de redefinição) e `FINANCEIRO` (cobranças), além do `ADMIN`; nenhum vê dado financeiro de usuário | M |
| D3 | Métricas de negócio no painel, agregadas e sem dado financeiro: cadastros, ativação, conversão de teste em pago, cancelamentos, receita recorrente mensal | M |
| D5 | Acesso de suporte com consentimento: o usuário autoriza por tempo limitado e o admin vê só diagnóstico, nunca lançamentos. Conflita com D-04; só entra com decisão explícita | M |
| C5 | Recibo e nota fiscal, e conciliação; depende da decisão fiscal | G |

---

# Backlog sem onda (T1)

Itens que não têm onda definida. Entram numa onda quando o autor decidir ou quando uma medida justificar.

- **C-01. Nenhuma exclusão pode ser desfeita** (só a conferência de fatura tem "Desfazer"). Mostrar "Excluído. Desfazer" por cerca de 8 s, começando por lançamento. Decisão pendente: (a) exclusão lógica no servidor, mais segura, com migração e filtro em toda consulta; ou (b) recriar o item pelo cliente, mais simples, mas o `id` muda e vínculos como acerto ou conferência se perdem. Depende de C-03 concluído. Esforço M.
- **C-02. Confirmação sem mostrar o impacto** (a verificar o que a API já devolve): em cancelar parcelamento, excluir acerto e encerrar ou excluir recorrência, mostrar a consequência concreta ("12 parcelas futuras, R$ 960,00, serão removidas"). Esforço P a M.
- **Funcionalidade 3, teto por categoria**: tabela `meta_categoria`, consumo por categoria (o resumo já agrega) e destaque no mês. Só aparece se o usuário ligar (D-03). Esforço M. A #3 prepara o terreno.
- **Funcionalidade 4, lembretes** (vencimento da fatura e fixos a confirmar): por e-mail (SMTP, custo P) ou Web Push (VAPID, assinaturas e agendador, custo M). Nunca por mensageria externa.
- **Funcionalidade 8, F4 além do consumo**: série e gráfico de preço do litro, km rodados e custo por km.
- **Verificação de UX**: `.claude/plano/decisoes.md:117` lista pendências conhecidas (por exemplo, o ramo `padroes.isError` esconde lista já carregada em refetch falho). Não reconferi cada uma; a verificar antes de priorizar.

## Fora do plano por decisão do autor (2026-12-18)

Tudo que usa API de IA ou envia mensagem por WhatsApp ou Telegram. Voltam a ser consideradas quando o autor decidir.

- **Funcionalidade 2, cobrança do "a receber" por mensagem**: texto pronto com o que cada responsável deve. Poderia voltar só com "copiar texto", sem WhatsApp.
- **Funcionalidade 5, parsers por emissor e fallback com IA na fatura**: o registro `parser/registry.ts` já escolhe por emissor, mas só existe o `ParserGenerico`. Exige amostras reais de cada emissor (G); a parte de IA conflita com D-06 (PDF só em memória).
- **Funcionalidade 6, registro de lançamentos por Telegram (depois WhatsApp)**: o bot interpreta texto, foto ou PDF, mostra o que entendeu e só grava após confirmação. A futura ADR precisa cobrir: pareamento com código de uso único (o `usuario_id` vem do vínculo no servidor), validação do segredo do webhook, idempotência por `(canal, update_id)`, o modelo só propõe e o caso de uso `CriarLancamento` decide, e consentimento explícito por canal, porque o texto e a mídia passam pelo provedor e pela API do modelo, o que conflita com D-06, RN-FAT-18 e RNF-11. Fases: 6a texto (M), 6b foto (M), 6c PDF e fatura (G), 6d WhatsApp (M). A credencial do protótipo pessoal já existe (ADR-15).

## Sugestões não escolhidas (2026-12-19)

Atalhos do app instalado (`shortcuts` no manifest, P), regras de classificação por padrão de texto (M), limite do cartão e limite disponível (M), objetivos da reserva (M a G) e importação de extrato CSV/OFX para Pix e débito (G, é o RF-FAT-15, hoje fora do escopo). Ficam registradas só aqui; voltam se o autor pedir.

## Descartado ou sem defeito

- `ANTHROPIC_API_KEY` e `ANTHROPIC_MODEL` no `docker-compose.yml` sem uso: reservados para o fallback com IA (`docs/06-arquitetura.md:243`).
- Upload de PDF e planilha: limite de corpo, assinatura `%PDF-`, zip-bomb e processamento em memória estão corretos.
- Isolamento: repositórios recebem `usuarioId` do contexto, sem exceção encontrada.
