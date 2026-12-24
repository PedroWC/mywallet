# Melhorias planejadas

**Estado atual:** Temporada 2 · Onda 8 (T2-O8) · status: planejada, não iniciada

Este arquivo contém **só** o que está planejado na temporada atual (T2) e o que ficou pendente da anterior (T1). Tudo que já foi entregue está em [`melhorias-implementadas.md`](melhorias-implementadas.md). Ao concluir um item, ele sai daqui e entra lá (skill `fechar-onda`). As regras de manutenção estão em `.claude/rules/temporadas-e-ondas.md`.

## Como ler

- **Temporada** (T1, T2…): ciclo com tema próprio. **Onda** (`T2-O3`): grupo de itens entregue junto, com spec, plano e fechamento.
- **Confirmado**: li o código e o caminho de execução está descrito. **A verificar**: depende de dado, volume ou ambiente que não medi.
- **Esforço**: P (até meio dia), M (1 a 3 dias), G (mais de 3 dias). Estimativas com a premissa de uma pessoa desenvolvendo.
- Migrações: a 013 é a última criada. A numeração abaixo (014 em diante) é provisória e segue a ordem de execução.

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
| **T2-O5** | Redesign das telas (UX) — encerrada (2026-12-21) | UX-01 a UX-11: rolagem lateral, componentes base e as telas pior avaliadas (Cadastros, Fixos, Configurações, Importação, Anual, Detalhe do lançamento) | 3 a 4 semanas | não |
| ~~**T2-O6**~~ | Abertura controlada — encerrada (2026-12-24) | A1 a A5, E2 e E4 entregues; abrir depende de passos do autor | — | 012 |
| ~~**T2-O7**~~ | Cobrança — encerrada (2026-12-24) | C1 a C4 e B3 a B6 entregues, com a venda desligada; ligar depende de passos do autor | — | 013 |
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
- D2 exige B1. D3 exige dados de assinatura e cobrança.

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
| D1, D3, D5 | 2 a 3 | 3 | nada |

## Decisões a tomar antes do código

1. Revogar D-05 e RN-USR-01 (cadastro público) e escolher o modo de entrada: fechado, lista de espera ou aberto (A2).
2. O que cada plano limita (B2 e B3) e se existe plano gratuito ou só período de teste.
3. Entidade fiscal (MEI ou empresa), que define recibo e nota (C5).
4. Acesso de suporte (D5): só entra se o autor aceitar uma exceção controlada à D-04, com consentimento do usuário.

**Restrições que continuam valendo:** o administrador não vê dado financeiro de outros usuários (D-04, RN-USR-08); isolamento por `usuario_id`; PDF só em memória (D-06); nenhum dado de cartão de pagamento passa pelo servidor; dado do usuário nunca é apagado por inadimplência.

## Ritual de abertura de cada onda

Executar a skill `abrir-onda`. Em resumo: conferir a onda anterior (CI verde, deploy verificado, critérios com teste, CHANGELOG e `melhorias-implementadas.md` atualizados), conferir pré-requisitos, fechar decisões em aberto como D- ou ADR, escrever critérios de aceitação com ID, spec, plano em PRs pequenos, migração compatível com a versão anterior, TDD, revisão com os agentes `revisor-*` e fechamento com `fechar-onda`.

## Cobertura mínima de testes e CI

Os mínimos estão em `.claude/rules/testes.md` (seção "Cobertura mínima por onda"). Desde a T2-O1 a CI impõe também cobertura ≥ 80% em `domain/` e `application/` da API, contrato OpenAPI em dia, varredura de isolamento por rota, teste de migração sobre dados e gitleaks. Pendente: o mínimo de 90% no código novo (verificação manual) e a proteção da branch `main` no GitHub (`docs/operacao.md`).

---

## T2-O2: visão do dinheiro — encerrada (2026-12-19), com pendência condicional

Entregue em `melhorias-implementadas.md`: #2, #3 e #5. Resta só o bloco abaixo, condicional a medida.

**M-09, M-11, M-12: só se o log de consulta lenta (O-03) mostrar número ruim.**
- **M-09**: login mantém conexão e `FOR UPDATE` durante o argon2 (`entrar.ts:41-54`, pool de 10). Medido com `bun run carga` em 2026-12-24 (máquina do autor): 50 logins simultâneos no mesmo e-mail, p95 de 1,2 s, e 200, p95 de 4,8 s, sem erro, e leitura com p95 de 97 ms durante os logins; não justifica mexer. Repetir no servidor; se ruim, verificar a senha fora da transação.
- **M-11**: sugestão de estabelecimento usa `ROW_NUMBER() OVER (PARTITION BY ...)` antes do `LIMIT` (`lancamento-repositorio-postgres.ts:345-373`). `EXPLAIN (ANALYZE, BUFFERS)` com 50 mil lançamentos; se passar de ~50 ms, trocar por `DISTINCT ON` com índice `(usuario_id, estabelecimento_normalizado, criado_em DESC)`.
- **M-12**: listagem de lançamentos faz `COUNT`/`SUM` e `OFFSET` a cada página (`lancamento-repositorio-postgres.ts:322-345`). Só mexer se o `EXPLAIN` mostrar custo relevante.

## T2-O6: abertura controlada — encerrada (2026-12-24), com o cadastro ainda fechado

Entregue em `melhorias-implementadas.md`: A1 a A5, E2 e E4. O que falta para **abrir** depende do autor, não de código (lista em `docs/operacao.md`, "Cadastro público"):

- Revisão jurídica de `docs/legal` e preenchimento de `TERMOS_CONTROLADOR` e `TERMOS_CONTATO`.
- Chaves do hCaptcha e SMTP em produção.
- Destino e chave SSH da cópia externa do backup.
- Plano padrão com limites no lugar do `FUNDADOR`.
- Triagem de `erro_cliente` e do log de consulta lenta em produção, que não foi possível nesta onda.
- Beta fechado com poucos convidados.

Pendências de código:

- **Obrigatória antes de abrir:** agrupar IPv6 por /64 nas chaves de limite por IP (`infra/http/ip.ts`) e do atraso de login (`entrar.ts`), mantendo IPv4 mapeado como IPv4. Hoje quem tem um /64 troca de endereço e escapa do limite.
- O log de erro do nginx mostra o caminho com o token do link quando a API está fora do ar.

Não escolhidos por ora: rotina LGPD completa por plano e dimensionamento por plano.

## T2-O7: cobrança — encerrada (2026-12-24), com a venda ainda desligada

Entregue em `melhorias-implementadas.md`: C1 a C4 e B3 a B6. O que falta para **vender** (passo a passo em `docs/operacao.md`, "Cobrança"):

- **Prova com contas de teste do Mercado Pago**, não feita por depender das credenciais do autor: aviso de assinatura (V1) e assinatura do webhook (V8), com o ciclo completo no cartão e no Pix.
- Revisão jurídica dos termos com cobrança; contador (nota fiscal e guarda das cobranças de contas excluídas).
- Preço do Pessoal, limites revisados, chaves de produção e dados de quem vende.

Pendências de código, nenhuma impede a venda:

- Pix aberto antes de o admin bloquear a conta ainda pode ser pago por até 24 h.
- Quem recebeu do admin um plano limitado sem prazo e depois paga por ele cai no Gratuito ao vencer, em vez de voltar ao plano dado.
- **Decisão do autor:** quem está na carência com o cartão recusado precisa cancelar, perdendo o plano na hora, para depois pagar por Pix. Deixar o Pix substituir o cartão nesse caso muda a RN-COB-07.
- Pix aberto continua "aguardando" por até 24 h se a pessoa mudar de ideia e pagar no cartão; pago também, vale um mês a mais.
- Assinatura que o Mercado Pago pausar não mostra o botão de cancelar.
- Conta com acesso bloqueado ainda recebe os lembretes de pagamento.
- Se faltar uma condição da venda (SMTP, termos ou dados de quem vende), quem já paga vê a renovação por Pix e ela é recusada.
- Corrigir o e-mail do pagador depois de uma falha repete a chave de idempotência: conferir na prova com contas de teste.
- Conferência diária do cartão lê só a primeira página de cobranças de cada assinatura.
- Aviso por e-mail sai no máximo uma vez: se o servidor de e-mail recusar as 3 tentativas, ele não é reenviado.
- Mudanças vindas do gateway não entram na auditoria, só em `cobranca` e na fila.
- Limite de cupom por IP e índice de `evento_gateway` por requisição, se o volume pedir. O limite por IP do webhook depende de o proxy enviar `X-Real-IP`, como o nginx do projeto faz.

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
- **Da cobrança (T2-O7), fora do escopo:** plano anual, cupom com desconto em dinheiro, reajuste de quem já assina e troca entre dois planos pagos.
- **Registro de acesso (Marco Civil, art. 15):** definir com advogado se o log precisa guardar IP e hora por 6 meses, e a retenção. Hoje o log da API não grava IP.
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
