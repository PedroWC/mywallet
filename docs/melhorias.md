# Melhorias planejadas

**Estado atual:** Temporada 2 · Onda 5 (T2-O5) · status: em andamento

Este arquivo contém **só** o que está planejado na temporada atual (T2) e o que ficou pendente da anterior (T1). Tudo que já foi entregue está em [`melhorias-implementadas.md`](melhorias-implementadas.md). Ao concluir um item, ele sai daqui e entra lá (skill `fechar-onda`). As regras de manutenção estão em `.claude/rules/temporadas-e-ondas.md`.

## Como ler

- **Temporada** (T1, T2…): ciclo com tema próprio. **Onda** (`T2-O3`): grupo de itens entregue junto, com spec, plano e fechamento.
- **Confirmado**: li o código e o caminho de execução está descrito. **A verificar**: depende de dado, volume ou ambiente que não medi.
- **Esforço**: P (até meio dia), M (1 a 3 dias), G (mais de 3 dias). Estimativas com a premissa de uma pessoa desenvolvendo.
- Migrações: a 010 é a última aplicada. A numeração abaixo (011 em diante) é provisória e segue a ordem de execução.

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
| ~~**T2-O1**~~ | Fechamento e segurança — encerrada (2026-12-19) | M-07, M-10, M-06, M-13 (premissa), restante do C-03, pendências do token de API, #4 modo discreto, Q1 gates de CI, specs da #10 e de planos, limpeza documental | 4 a 7 dias | 007 |
| ~~**T2-O2**~~ | Visão do dinheiro — encerrada (2026-12-19) | #2, #3 e #5 entregues; M-09, M-11, M-12 seguem condicionais ao O-03 | — | não |
| ~~**T2-O3**~~ | Núcleo do lançamento — encerrada (2026-12-20) | Funcionalidade 7 F2 a F5, #10 divisão e #8 etiquetas entregues | — | 008, 009, 010 |
| ~~**T2-O4**~~ | Fundação de plataforma — encerrada (2026-12-20) | B1, B2, D2, D4 entregues; E1 e B4 parciais (o restante vai à T2-O6 A1 e à T2-O7) | — | 011 |
| **T2-O5** | Redesign das telas (UX) — em andamento | UX-01 a UX-11: rolagem lateral, componentes base e as telas pior avaliadas (Cadastros, Fixos, Configurações, Importação, Anual, Detalhe do lançamento) | 3 a 4 semanas | não |
| **T2-O6** | Abertura controlada — planejada (aguarda a T2-O5) | A2, A3, A4, A5, A1, E2, E4; beta fechado com poucos convidados | 2 a 3 semanas | 012 |
| **T2-O7** | Cobrança | C3, B6, B3, B4, B5; depois C1, C2, C4 | 3 a 5 semanas | 013 |
| **T2-O8** | Administração madura | D1, D3, D5 (se decidido), C5 (se houver decisão fiscal) | 1 a 3 semanas | 014 |

Alternativa a considerar: se a #10 for mais urgente que a visão do dinheiro, a T2-O3 pode vir antes da T2-O2. O custo é que a #10 só passa pelo `GuardaDeCota` depois.

## Pré-requisitos e relações

```
T2-O1 (encerrada) ──────────────────────────────────────────┐
T2-O2 (encerrada)                                            │
T2-O3: F7 → #10 → #8        (F7 antes: aporte sem meio e validação por tipo)
T2-O3 ──► T2-O4: cota vale para os casos de uso novos
T2-O4 (B1, B2, E1, D4) ──► T2-O5 (UX) ──► T2-O6 (A1..A5, E2, E4) ──► T2-O7 (C3 → C1)
                           (a UX vem antes da abertura: quem chega de fora já encontra as telas novas;
                            não depende das demais, só do componente de folha da FolhaLancamento)
T2-O7 (B5) ──► C4 inadimplência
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

Os mínimos estão em `.claude/rules/testes.md` (seção "Cobertura mínima por onda"). Desde a T2-O1 a CI impõe também cobertura ≥ 80% em `domain/` e `application/` da API, contrato OpenAPI em dia, varredura de isolamento por rota, teste de migração sobre dados e gitleaks. Pendente: o mínimo de 90% no código novo (verificação manual) e a proteção da branch `main` no GitHub (`docs/operacao.md`).

---

## T2-O2: visão do dinheiro — encerrada (2026-12-19), com pendência condicional

Entregue em `melhorias-implementadas.md`: #2, #3 e #5. Resta só o bloco abaixo, condicional a medida.

**M-09, M-11, M-12: só se o log de consulta lenta (O-03) mostrar número ruim.**
- **M-09**: login mantém conexão e `FOR UPDATE` durante o argon2 (`entrar.ts:41-54`, pool de 10). Medir com `autocannon`, 50 logins simultâneos no mesmo e-mail. Se ruim, verificar a senha fora da transação.
- **M-11**: sugestão de estabelecimento usa `ROW_NUMBER() OVER (PARTITION BY ...)` antes do `LIMIT` (`lancamento-repositorio-postgres.ts:345-373`). `EXPLAIN (ANALYZE, BUFFERS)` com 50 mil lançamentos; se passar de ~50 ms, trocar por `DISTINCT ON` com índice `(usuario_id, estabelecimento_normalizado, criado_em DESC)`.
- **M-12**: listagem de lançamentos faz `COUNT`/`SUM` e `OFFSET` a cada página (`lancamento-repositorio-postgres.ts:322-345`). Só mexer se o `EXPLAIN` mostrar custo relevante.

## T2-O5: redesign das telas (UX), sem migração — em andamento

Origem: revisão de 28 telas com o app rodando (`docs/propostas-ux/`, 2026-12-20). Spec: `docs/superpowers/specs/2026-12-20-t2-o5-redesign-das-telas-design.md`; plano com modelo sugerido por tarefa: `docs/superpowers/plans/2026-12-20-t2-o5.md`. Só apresentação e fluxo: nenhuma migração e nenhum endpoint novo. Decisão: opção A (a recomendada) em todas as telas com alternativas.

| # | Item | Esforço |
|---|---|---|
| UX-01 | Corrigir a rolagem lateral da página em 390 px (Anual, Reserva, Parcelas, Conferência, Lançamentos), com e2e que confere `scrollWidth ≤ largura` | P |
| UX-02 | Componentes base: `Folha` (extraída da `FolhaLancamento`), `LinhaDeLista`, `CabecalhoSubpagina`, `SeletorDeOpcoes`, `Interruptor`, `SeletorDeMes`, `CampoArquivo`, `AvisoComDesfazer`, ícones novos; consistência de raios (`CampoTexto` × `CLASSE_CAMPO`) | M |
| UX-03 | Cadastros (S-19): abas com ícone, lista em grupo, formulários e ações em folha, exclusão em uso com "Inativar" | M |
| UX-04 | Fixos (S-08): resumo, "Gerar fixos", lista ordenada pelo dia, sugestões recolhidas, formulário em folha | M |
| UX-05 | Configurações (S-20): índice com subpáginas, sessões com nome legível, "Sair" separado | M |
| UX-06 | Importar fatura e planilha (S-11, S-21): cartão e mês como opções de um toque, área de arquivo em pt-BR, estados de leitura e erro | P a M |
| UX-07 | Anual, Reserva e Parcelas (S-18, S-17, S-09): destaque do ano, meses com barra, progresso | M |
| UX-08 | Detalhe do lançamento em modo leitura e lista agrupada por dia (S-07, S-06) | M |
| UX-09 | Telas menores: Mais, A receber, Faturas, Item da fatura, Etiquetas, Veículo, Pendentes | M |
| UX-10 | Admin: Usuários, Convites, Auditoria, Planos | P a M |
| UX-11 | Reparar o povoamento de `apps/web/telas/capturar.spec.ts` (`LANCAMENTO_CAMPO_NAO_APLICAVEL`) e refazer as capturas | P |

Fora da onda, porque exigem API ou migração: ícone e cor por categoria, "usada em N lançamentos" nos cadastros, contagem por status na listagem de faturas e "último acerto" no A receber (ficam em "Backlog sem onda").

## T2-O6: abertura controlada (migração 012) — planejada, aguarda a T2-O5

| # | Item | Esforço |
|---|---|---|
| A2 | Modo de cadastro configurável pelo admin: `fechado` (como hoje), `lista de espera` ou `aberto`, sem novo deploy | P a M |
| A3 | Limite global de usuários configurável pelo admin; ao atingir o teto o cadastro vira lista de espera e o admin libera em lotes | P |
| A4 | Proteção contra abuso no cadastro: CAPTCHA, limite de taxa por IP e por domínio de e-mail, bloqueio de e-mail descartável | M |
| A5 | Termos de uso e política de privacidade com aceite registrado (versão e data) e reaceite quando mudarem (LGPD) | M |
| A1 | Cadastro público com verificação de e-mail: formulário, link de confirmação de uso único, conta criada só depois de confirmar. O estado `usuario.email_verificado_em` já existe (T2-O4): o cadastro público grava nulo até confirmar | M |
| E2 | Limite de taxa compartilhado em banco ou Redis (M-13), para valer com mais de uma instância e sobreviver a deploy | M |
| E4 | Backup externo obrigatório e monitoramento com alerta (disponibilidade, fila de e-mail, webhook de pagamento falhando) | M |

Ordem interna (revista na abertura: E2 antes de A4, que usa o contador compartilhado): E2, A2, A3, A5, A4, A1, E4. Decisões em ADR-19 e D-12; spec e plano em `docs/superpowers/`. O modo `fechado` é o padrão até tudo estar pronto. Antes de abrir: teste de carga leve com `autocannon` (login simultâneo, p95 de leitura, RNF-12) e um beta fechado com poucos convidados. Não escolhidos por ora: rotina LGPD completa por plano e dimensionamento por plano.

## T2-O7: cobrança (migração 013)

| # | Item | Esforço |
|---|---|---|
| C3 | Pix manual: o admin marca o pagamento como recebido e a vigência é estendida; valida o negócio antes do gateway | P a M |
| B6 | Período de teste (por exemplo 14 dias) e cupom, definidos pelo admin | P a M |
| B3 | Funcionalidades por plano (feature flags): importação de PDF, exportação, token de API e agente, relatório anual, modo 50/30/20 | M |
| B4 | Upgrade por checkout na tela "Meu plano" (uso, avisos aos 80% e 100% e pedido de ampliação ao admin saíram na T2-O4) | P |
| B5 | Ao estourar ou vencer: somente leitura com carência de N dias; consulta e exportação continuam | M |
| C1 | Cobrança recorrente por gateway com Pix e cartão (Asaas, Mercado Pago, Stripe ou Pagar.me). Checkout hospedado e webhook assinado e idempotente que atualiza a assinatura. Exige ADR | G |
| C2 | Histórico de cobranças, segunda via e cancelamento no próprio app | M |
| C4 | Inadimplência: tentativas, e-mails de aviso (tipo `AVISO`, já suportado pelo envio com registro da T2-O4), carência e rebaixamento para o plano gratuito (B5) | M |

Testes a prever: webhook com assinatura inválida rejeitada, idempotência por evento, replay e fluxo completo no sandbox do gateway.

## T2-O8: administração madura (migração 014)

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
- **Aviso de depreciação do `pg`** (achado na triagem da T2-O3): na subida da API aparece "Calling client.query() when the client is already executing a query is deprecated", que deixa de funcionar no `pg@9`. Origem não identificada (executor de migrações ou consulta sem `await` no mesmo cliente); investigar com `bun --trace-warnings`. Esforço P.
- **Verificação de UX**: `.claude/plano/decisoes.md:117` lista pendências conhecidas (por exemplo, o ramo `padroes.isError` esconde lista já carregada em refetch falho). Não reconferi cada uma; a verificar antes de priorizar.

## Propostas de funcionalidades (2026-12-20)

Quinze propostas novas, ainda **sem onda e sem decisão do autor**. Cada uma tem problema, fluxo, métrica, esforço, riscos, LGPD e critérios Dado/Quando/Então (`PFxx-CA-yy`) em [`propostas-funcionalidades.md`](propostas-funcionalidades.md). Nenhuma contraria D-03, D-04, D-06, centavos inteiros nem o isolamento por usuário; nenhuma usa IA ou mensageria externa. Prioridade: **Agora** (antes ou junto da cobrança), **Próximo**, **Depois**.

| # | Proposta | Esforço | Prioridade | Observação |
|---|---|---|---|---|
| PF-01 | Primeiros passos guiados: renda, cartões com fechamento e vencimento, contas fixas e responsáveis | M | Agora | Para quem chega pelo cadastro público (T2-O6) |
| PF-02 | Lançamentos favoritos: pares frequentes preenchidos com um toque, também offline | P | Agora | |
| PF-03 | Classificar pendentes em grupo (por estabelecimento) e lembrar a categoria com regra exata | P a M | Agora | Estende "regras de classificação" das sugestões não escolhidas |
| PF-04 | Agenda de vencimentos e "melhor cartão hoje", com arquivo de calendário gerado no aparelho | P a M | Agora | Usa o vencimento do cartão, hoje sem uso; confirma a regra antes do PF-05 |
| PF-05 | "Vai faltar no vencimento?": saldo informado pelo usuário e projeção dia a dia com as faturas | G | Próximo | Exige regra nova para a data de vencimento da fatura |
| PF-06 | Fixos não mensais (IPVA, IPTU, seguro) com provisão mensal | M | Próximo | Muda a RN-REC-01 |
| PF-07 | Simulador "Posso comprar?": efeito de uma compra nos próximos meses, sem gravar | M | Próximo | |
| PF-08 | Central de avisos calculada na leitura (ritmo, fatura acima do normal, cobrança repetida, parcela terminando, a receber parado) | M | Próximo | Prepara o conteúdo dos lembretes da funcionalidade 4 |
| PF-09 | Revisão do mês e retrospectiva do ano | M | Próximo | |
| PF-10 | Indicadores de saúde financeira com explicação | P a M | Depois | |
| PF-11 | Cobrar o responsável: (A) Pix copia-e-cola gerado no aparelho; (B) extrato do responsável por link revogável | A: P, B: M | A: Agora, B: Próximo | B exige decisão nova sobre a P-01. Retoma a funcionalidade 2, só com "copiar texto" |
| PF-12 | Fixos e parcelas divididos | M a G | Próximo | Muda a RN-DIV-06 |
| PF-13 | Importar histórico de outros apps e bancos por CSV | M a G | Próximo | Relaciona-se ao RF-FAT-15 (hoje fora do escopo) |
| PF-14 | Colar notificação do banco, atalhos do app instalado e compartilhar com o app (`share_target`) | M | Depois | Retoma "atalhos do app instalado" |
| PF-15 | Relatório de despesas dedutíveis do IR | P a M | Agora (sazonal) | Precisa estar no ar até fevereiro |

**Divisão em ondas sugerida** (decisão do autor): *Ativação e hábito* (PF-01 a PF-04, PF-11A, PF-15), de preferência antes da cobrança (T2-O7), para validar o preço com quem de fato ativou; *T3-O1 Planejar o caixa* (PF-06, PF-07, PF-05); *T3-O2 Insights* (PF-08, PF-09, PF-10); *T3-O3 Família e migração* (PF-12, PF-11B, PF-13, PF-14). **Apostas iniciais:** PF-01, PF-05 entrando pelo PF-04, e PF-08.

**Decisões que dependem do autor:** se a onda de ativação entra antes da T2-O7 (renumeraria as seguintes); regra nova para a data de vencimento da fatura; mudança na RN-REC-01 (periodicidade) e na RN-DIV-06 (divisão herdada); decisão nova sobre a P-01 para o extrato por link. Ideias descartadas, com o motivo: conta conjunta, anexos de comprovante e Open Finance.

**Pendências de UX que dependem de API ou migração** (saíram da T2-O5): ícone e cor por categoria (coluna nova em `categoria`), "usada em N lançamentos" nos cadastros, contagem de itens por status na listagem de faturas e "último acerto" na listagem do A receber. Detalhes em `docs/propostas-ux/README.md` §7.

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
