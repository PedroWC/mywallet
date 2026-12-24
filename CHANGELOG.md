# Changelog

Todas as mudanças relevantes deste projeto. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

Os identificadores `HU-`, `RF-` e `RN-` vêm da especificação em [`docs/`](docs/README.md).

## [Não lançado]

### Adicionado

- **Teto por categoria** (RN-TET-01 a RN-TET-06, RF-TET-01 a RF-TET-03, HU-35): em Configurações → Preferências, ligue o recurso e defina quanto gastar por mês em cada categoria. O Mês mostra quanto resta ou passou, com a situação em texto. Conta só o que é seu, vale do mês atual em diante e nasce desligado, em todos os planos. Rotas `GET /tetos` e `PUT /tetos/:categoriaId`; `tetos` no resumo do mês e `tetosCategoria` na exportação. Migração 015.
- **Lembretes de vencimento por e-mail** (RF-CFG-04, HU-34, RN-LEM-01 a RN-LEM-07): quem ligar em Configurações → Preferências recebe, 3 dias antes, um aviso com as faturas do cartão e as contas fixas que vão vencer. Desligados por padrão; o e-mail mostra só nome e data, nunca valores. A política de privacidade mudou de versão (2026-12-24.3) e pede novo aceite. Migração 016.
- **Métricas do negócio** em Admin → Métricas (T2-O8, D3, RN-MET-01 a RN-MET-04): cadastros, ativação, conversão do teste, cancelamentos, pagantes, receita recorrente e recebido por mês, sem dado de pessoa.
- **Papéis administrativos Suporte e Financeiro** (T2-O8, D1, RN-PAP-01 a RN-PAP-06, ADR-21, D-14), com permissões próprias, no convite e em Usuários. Migração 017.
- **Desfazer a exclusão de lançamento** (C-01, HU-11, RN-LAN-13 a RN-LAN-18): depois de excluir, o aviso "Excluído. Desfazer" fica 8 s na tela e traz o lançamento de volta com o mesmo id, divisão, abastecimento e etiquetas. Volta não conferido. Se algo de que ele dependia mudou, o app explica e nada é gravado. A cópia temporária é apagada pelo expurgo diário depois de 1 dia e entra na exportação dos dados. Migração 014.
- **Cobrança dos planos** (T2-O7, B3 a B6, C1 a C4, ADR-20, D-13): assinatura no cartão, que renova sozinha, ou Pix por mês, sempre na página do Mercado Pago; nenhum dado de cartão passa pelo servidor. Mais → Meu plano ganha contratação, cupom, histórico de cobranças, cancelamento da renovação e desistência com devolução em 7 dias. Página pública `/planos` com a comparação e os dados de quem vende. Teste grátis e cupom de dias, avisos por e-mail, carência de 7 dias e volta ao Gratuito sem apagar nada. O admin define preço, recursos de cada plano, teste, carência e cupons, vê as cobranças do serviço e registra pagamento recebido por fora. **A venda nasce desligada** e a API recusa ligá-la enquanto faltar uma condição; antes de ligar, falta provar o fluxo com contas de teste do Mercado Pago. Migração 013.
- **Recursos por plano** (T2-O7, B3): importar fatura em PDF, relatórios do ano, acesso para agentes e modo 50/30/20 podem ser desligados por plano; nascem todos liberados. Exportar os dados nunca depende do plano.
- **Alerta de pagamento falhando** no painel do admin (T2-O7, E4).
- **Cadastro público controlado** (T2-O6, A1 a A5, ADR-19, D-12): o admin escolhe em Admin → Cadastro entre fechado (padrão), lista de espera e aberto, sem deploy, com teto de contas. Quem se cadastra informa o e-mail, aceita os termos, passa pelo hCaptcha e recebe um link de 24 h para definir nome e senha; só então a conta existe. A lista de espera é liberada em lotes, como convites, e apagada 30 dias depois da liberação ou 180 dias depois da entrada. A API recusa abrir sem hCaptcha, SMTP, termos vigentes e plano padrão com limites. Limites por IP, e-mail e domínio (provedores públicos com teto próprio) e recusa de e-mail descartável. Migração 012.
- **Termos de uso e política de privacidade** (T2-O6, A5): páginas públicas `/termos` e `/privacidade`, aceite registrado por versão e novo aceite quando o texto muda. Quando `TERMOS_CONTROLADOR` e `TERMOS_CONTATO` forem preenchidas, as contas existentes também verão a tela de aceite no próximo acesso. Os textos ainda dependem de revisão jurídica.
- **Cópia do backup para outro servidor** (T2-O6, E4): `docker/backup/copia-rsync.sh` por SSH, e alerta no painel do admin quando a cópia externa está atrasada ou desligada.
- **`bun run carga`** (T2-O6): teste de carga leve de leitura e login (RNF-12, M-09). Inclui a lista de faturas.
- **`bun run a11y`**: varredura de acessibilidade em todas as rotas, nos dois temas, em 360 e 1440 px. **`bun run carga`** mede cada leitura em separado e aceita `CARGA_LANCAMENTOS`.
- **`bun run lighthouse`**: Lighthouse móvel da tela do mês com sessão e dados (RNF-14), também na CI.

### Alterado

- A auditoria registra o papel de quem fez cada ação administrativa. `link` em `POST /admin/usuarios/:id/link-redefinicao` passa a ser opcional: só o administrador o recebe (T2-O8).
- **Termos de uso e política de privacidade** com as condições de cobrança e o Mercado Pago como destinatário (T2-O7): versão nova, então quem já tinha aceitado verá a tela de aceite de novo.
- **Conta bloqueada pelo admin** deixa de ser cobrada no cartão (T2-O7).
- **Limites de taxa e atraso de login no banco** (T2-O6, E2, M-13): sobrevivem ao deploy e valem com mais de uma instância.
- **Lista de faturas mais rápida** (RNF-12): o total lançado sai de três consultas, e não mais de duas por fatura.
- **Abertura do app mais rápida no celular** (RNF-14): o resumo do mês não espera mais os padrões do lançamento, e login, Lançamentos, Faturas, Mais e Configurações saíram do pacote inicial (174 → 143 KB gzip).

- **Redesign das telas** (T2-O5, UX-01 a UX-11): `Folha` genérica e componentes base (lista, cabeçalho de subpágina, seletor de opções, interruptor, seletor de mês, campo de arquivo, desfazer); Cadastros, Fixos, Configurações (índice e subpáginas), importação, Anual, Reserva, Parcelas, Lançamentos (por dia, detalhe em leitura, Pendentes com categorias rápidas), Mais, A receber, Faturas, Item da fatura, Etiquetas, Veículo e Admin em nova apresentação. Sem migração e sem endpoint novo.

### Corrigido

- **Acessibilidade e telas estreitas:** o anel de foco aparece inteiro nas listas, o prazo do "Desfazer" para enquanto o botão está em uso, cada página da administração tem o próprio título e nada desliza para o lado em 360 px.
- **Leitor de tela** (WCAG 2.5.3): as linhas de Fixos e de Faturas leem também o valor, o dia e a situação, e não só o nome.
- **Cobrança** (T2-O7): trocar o Pix pelo cartão não deixa mais a tela em "aguardando"; assinatura pausada pelo Mercado Pago pode ser cancelada; conta bloqueada não recebe lembrete de prazo; e quem já paga por Pix renova mesmo se faltar uma condição da venda.
- **Limites por IP em IPv6** contam o bloco /64, e trocar de endereço dentro dele não escapa mais do limite (RNF-04, RN-USR-14).
- Consultas em paralelo na mesma conexão do banco, que deixariam de funcionar na próxima versão do driver.
- **Página pública presa em "Carregando…"** (T2-O7): sem sessão, a abertura limpava o cache com a consulta da página em curso. Atingia confirmação de cadastro, convite, redefinição de senha, termos e privacidade.
- **Cortesia vencida virava permanente** (T2-O7): a lista do admin mostrava o plano gravado, e salvar outra mudança da conta apagava o fim do prazo. Agora mostra o plano que vale.
- **Token dos links no log** (T2-O6): o token de convite, redefinição de senha e confirmação de cadastro não aparece mais no relato de erros do navegador nem no log de acesso do nginx.
- **Tema claro/escuro no PWA** (hotfix): o app só seguia o sistema, sem opção na interface. Agora um botão (acima do conteúdo e no cabeçalho das subpáginas) alterna Automático → Claro → Escuro; a escolha fica no aparelho e é aplicada antes da primeira pintura (`/tema-inicial.js`, sem script inline por causa da CSP). Sem migração e sem endpoint novo.
- Rolagem lateral da página em 390 px (Anual, Reserva, Parcelas, Conferência, Lançamentos).
- Povoamento de `apps/web/telas/capturar.spec.ts` respeita as regras de lançamento por tipo.

### Segurança

- **Leitura de PDF e de planilha num processo à parte** (RNF-08), com prazo, teto de memória e limite de leituras por usuário.
- **Formato de e-mail** mais estrito no cadastro e no envio, e no máximo 3 links de redefinição de senha por hora para cada e-mail (RN-USR-15).
- Só o administrador age sobre contas administrativas, e o último administrador não pode ser passado a nenhum outro papel (T2-O8).

## [2.2.0] - 2026-12-20

### Adicionado

- **Planos e cotas** (T2-O4, B1, B2, D2, D4 e B4, ADR-18): cada conta tem um plano (`FUNDADOR` sem limite para as contas existentes, `GRATUITO`, `PESSOAL`) e o servidor aplica os limites em lançamentos por mês, faturas por mês, meses de histórico, meios, responsáveis, veículos, fixos, etiquetas e tokens de API. Estouro responde `422 COTA_EXCEDIDA`; conta somente leitura responde `422 CONTA_SOMENTE_LEITURA`. O admin edita planos e assinaturas com motivo e auditoria (`/admin/planos`, `/admin/usuarios/:id/assinatura`) e vê plano e contagens de uso, nunca valores (D-11). Mais → Meu plano mostra o uso e avisa aos 80% e 100% (`GET /eu/plano`); Admin → Planos edita o catálogo e cada usuário tem "Plano e cota", busca e resumo de uso. Cortesia de até 1 ano. "Pedir ampliação" registra o pedido para o admin (`POST /eu/plano/ampliacao`), e mudança de plano avisa o usuário por e-mail. As contas passam a ter o estado de e-mail verificado (`email_verificado_em`), visível ao admin. Migração 011.
- **E-mail com registro e alerta** (T2-O4, E1): envio com 3 tentativas, registro em `envio_email` sem endereço nem conteúdo, alerta no painel do admin para falhas e para SMTP ausente.

### Alterado

- O teto fixo de 200 etiquetas por usuário virou o limite `etiquetas` do plano.

## [2.1.0] - 2026-12-20

### Adicionado

- **Lançamentos por tipo** (T2-O3, funcionalidade 7): o aporte à reserva pede só o valor (sem meio, categoria nem responsável), a receita não tem categoria nem cartão de crédito, e campo que não se aplica ao tipo é recusado com `LANCAMENTO_CAMPO_NAO_APLICAVEL`. Atalho "Estornar" na despesa, "Completar meta" no aporte e "Pendentes de classificação" só com despesa e estorno. O agente registra só despesas e estornos. Migração 008 (meio nulo no aporte e `CHECK` por tipo).
- **Índice de auditoria** (T2-O1, M-10): `ix_auditoria_alvo` acelera a consulta por alvo (migração 007).
- **Premissa do limite de taxa** (T2-O1, M-13): limite e atraso de login ficam em memória, por processo; registrado em `docs/06-arquitetura.md`.
- **Divisão de lançamento** (T2-O3, #10): despesa ou estorno dividido entre 2 a 10 responsáveis (partes iguais ou valor de cada um), com totais, saldo a receber e extrato por responsável usando a parte de cada um. O valor e o ajuste à fatura reescalam a divisão; a conferência 1:1 não muda; entra na exportação. Migração 009 (`lancamento_divisao` e visão `lancamento_parte`).
- **Etiquetas** (T2-O3, #8): marque lançamentos de um mesmo evento (até 10 por lançamento, 200 por usuário) e veja o total de cada etiqueta (despesa menos estorno, valor inteiro). Cadastro em Mais → Etiquetas, seletor no formulário, filtro e edição em lote na lista; entram na exportação (`GET/POST/PATCH/DELETE /etiquetas`). Migração 010.
- **Categorias ao longo do ano** (#3): matriz categoria × mês na tela Anual, com variação e exportação em CSV (`GET /relatorios/anual/categorias`).
- **Projeção dos próximos meses** (#2): na tela Parcelas, quanto já está comprometido por parcelas e fixos e quanto sobra da receita fixa, marcado como estimativa (`GET /projecao`).
- **Sugestão de virar fixo e aviso de aumento** (#5): despesas que se repetem 3 meses seguidos viram sugestão de fixo; fixo que subiu 5% ou mais gera aviso. A dispensa fica no aparelho (`GET /recorrencias/sugestoes`).

## [2.0.0] - 2026-12-19

### Adicionado

- **Modo discreto** (#4): botão que troca os valores por "R$ •••", guardado no aparelho; leitor de tela anuncia "valor oculto".
- **Atraso progressivo no login** (M-06, D-10, RN-USR-14): falhas de senha contam por par (e-mail, IP), com espera de 1, 2, 4, 8… s (teto de 15 min) a partir da 4ª, sem travar a conta de ninguém e sem revelar se o e-mail existe.
- Tokens de API (sem segredo) na exportação dos dados da conta.
- **Gates de CI** (Q1): cobertura ≥ 80% em `domain/` e `application/`, contrato OpenAPI em dia, varredura de isolamento em todas as rotas e teste de migração sobre dados. Proteção da branch `main` documentada em `docs/operacao.md`.
- Migração 007 (`usuario.tokens_validos_apos` e `ix_auditoria_alvo`), só aditiva.
- Specs da divisão de lançamento (#10) e de planos e cotas (B1, B2).

### Alterado

- **Access token deixa de valer** após logout, troca ou redefinição de senha, encerramento de outras sessões e bloqueio do usuário (M-07).
- O bloqueio de 15 min por 5 falhas deixa de valer no login e fica só na troca de senha e na exclusão da conta (RN-USR-10).
- Excluir fatura, reabrir fatura e inativar item de cadastro em uso passam a usar a confirmação padrão `ConfirmarAcao` (C-03).

**Também na 2.0.0, entregue na Temporada 1:**

### Adicionado

- **Token de API para um agente externo** (RF-AUT-09, RN-USR-13, ADR-15): em Ajustes > Acesso para agentes o usuário cria, lista e revoga tokens `ext_...` de poder mínimo (validade de 1 a 365 dias; escopos `lancamentos:criar` e `cadastros:ler`). O token vale só em `POST /agente/lancamentos` e `GET /agente/cadastros`, com limite de 20 por minuto e 300 por dia, e nunca nas demais rotas.
- Lançamentos ganham `origem` (`APP` ou `AGENTE`), exposta no DTO e filtrável em `GET /lancamentos?origem=`.
- Migração 002 (`token_api` e `lancamento.origem`), só aditiva.
- **Limites do token de API por usuário** (RN-USR-13): administrador passa a ter 100 por minuto e 1000 por dia (usuário comum segue com 20 e 300). O admin ajusta o limite de um usuário em `PUT /admin/usuarios/:id/limites-token` (auditado); `null` volta ao padrão do papel. Migração 003, só aditiva (colunas anuláveis em `usuario`). A tela de Usuários (S-23) ganhou o diálogo "Limites do token de API", e a listagem de usuários passou a trazer `limitesToken` (limite efetivo e ajuste).
- **Diagnóstico de erros** (E-01, E-02, E-03, O-01): erro de conexão do pool do PostgreSQL vai ao log em `warn` só com código e nome; `uncaughtException` e `unhandledRejection` registram `fatal` e encerram o processo com código 1 (saída forçada após 10 s); toda linha `requisicao` de usuário autenticado (sessão ou token de API) leva `usuario_id`; em falha 5xx a tela mostra "Código: <request_id>" para achar a linha do log.
- **Lançamento offline** (ADR-14, RF-LAN-13, HU-28 a HU-30): sem rede, o lançamento avulso novo entra numa fila local (IndexedDB), aparece com o selo "pendente de envio" e é reenviado com a mesma chave de idempotência, sem duplicar.
- **Estatísticas do veículo** (funcionalidade 8, migração 005, só aditiva): cadastro de veículo, registro de abastecimento no lançamento, cálculo de consumo e tela com as estatísticas; o agente externo também registra abastecimento e lista veículos.
- **Layout de computador** (funcionalidade 9, ADR-17): a partir de 1024 px há trilho lateral, Mês em duas colunas com o dia do calendário clicável, tabela de lançamentos com edição direta na célula e painel operacional do administrador, sem dado financeiro (D-04).
- **Reporte de erros do cliente** (M-14, migração 004, só aditiva): tela de erro em pt-BR, fila local com reenvio para `POST /api/v1/erros-cliente` (público, com limite de taxa) e expurgo de 30 dias.
- **Observabilidade** (O-02, O-03): uma linha de log por caso de uso (nome, usuário, resultado, duração, sem valores) e aviso de consulta lenta com limite configurável.
- **Operação** (M-05): deploy com volta automática para a imagem anterior, imagens publicadas no GHCR, backup com cópia externa opcional e teste de restauração, tudo em `docs/operacao.md`.

### Corrigido

- **Competência da fatura do cartão** (RN-LAN-03, D-09): a atribuição automática jogava para janeiro a compra de 03/12 a 02/01 de um cartão que fecha dia 2. O padrão passa a ser o mês em que o ciclo começa (dezembro), e a escolha entre isso e o mês em que a fatura fecha fica em Configurações > Competência da fatura do cartão. Migração 006 (coluna `parametro_usuario.convencao_competencia`, só aditiva, padrão `INICIO_CICLO`); lançamentos já gravados não são recalculados.
- **Janela de reuso do refresh token** (M-03, RN-USR-11): reapresentar o mesmo token em até 20 s do consumo reemite a sessão em vez de derrubar a família; corrida entre abas e resposta perdida em rede ruim não deslogam mais.
- **Importação de fatura** (M-02): linha de PDF com descrição só de símbolos (ex.: `05/12 *** 10,00`) não derruba mais a importação; o item entra na conferência com a descrição original e a coluna normalizada recebe `sem descricao`.
- **Erros de constraint do PostgreSQL** (M-04): violação `23xxx` que o domínio deixou passar responde `422 DADO_INCONSISTENTE`, sem texto do banco, em vez de `500`.

### Alterado

- **Expurgo diário ampliado** (M-01): além da idempotência (30 dias), remove refresh tokens e redefinições de senha expirados há mais de 7 dias, convites nunca aceitos vencidos há mais de 30 dias e a auditoria `AUTH_LOGIN_FALHA` com mais de 90 dias. A retenção está em `docs/operacao.md`.
- **Cache do cliente** (M-08): consultas ficam frescas por 30 s (trocar de aba ou voltar o foco não refaz tudo em rede móvel) e não repetem em erro 4xx (o detalhe de algo inexistente mostra o erro na hora); falha de rede e 5xx repetem uma vez. A conferência de fatura e seus candidatos seguem sempre atualizadas (`staleTime` 0).
- **O banco passou de Oracle Free para PostgreSQL 18** (ADR-13), com o driver `pg`. As migrações Oracle 001..007 viraram um único `db/migrations/001_schema.sql`; a tag `v-oracle-final` guarda o último estado com Oracle.
- O backup usa `pg_dump` em formato custom (mesma retenção de 30 dias e mesmo `BACKUP_COPIA_CMD`) e a restauração usa `pg_restore`.
- **Ação necessária ao atualizar:** no `.env`, sai `ORACLE_PASSWORD` e entra `POSTGRES_PASSWORD` (administrador do banco); `APP_USER` e `APP_USER_PASSWORD` continuam e agora são o usuário do app no PostgreSQL, sem privilégios de administração. Os dados do Oracle não são migrados.
- A ordenação por nome segue a collation ICU `pt-BR`.

### Segurança

- A API e o backup conectam no banco com um usuário sem privilégios de administração.
- Erro do banco vai ao log só com código e nomes, sem os valores da linha recusada; o servidor usa `log_error_verbosity=terse`.

### Corrigido

- Id fora da faixa do banco e byte nulo em texto respondem 4xx, não 500.

### Removido

- A recuperação manual de migração interrompida: no PostgreSQL o DDL é transacional.

## [1.0.0] - 2026-12-15

Primeira versão: o MVP completo (fases 0 a 5) e o endurecimento feito na auditoria final.

### Adicionado

- **Fundação (fase 0):** monorepo Bun com `apps/api`, `apps/web` e `packages/shared`; TypeScript `strict`; Hono, pino e erros em RFC 7807 com `code` estável; pool Oracle (`oracledb` Thin), Unit of Work e executor de migrações; PWA com React, Vite, TanStack Query e Tailwind; Docker Compose com Oracle, API, nginx e backup; CI com lint, tipos, testes, build, Lighthouse e varredura de segredos.
- **Acesso (fase 1, HU-01 a HU-05):** entrada com bloqueio progressivo, recuperação e troca de senha, convites (não há cadastro público), bloqueio e gerenciamento de usuários, sessões com refresh rotativo e auditoria. O administrador não vê dados financeiros.
- **Cadastros e lançamentos (fase 2, HU-06 a HU-12):** meios de pagamento, responsáveis e categorias; onboarding com titular e categorias sugeridas; lançamento rápido com competência do cartão, sugestões, alerta de duplicidade, edição em lote, exclusão e filtros; `Idempotency-Key` no `POST`.
- **Fixos, parcelas, mês e importação (fase 3, HU-13 a HU-17, HU-25):** lançamentos fixos e geração mensal; compras parceladas com todas as parcelas; resumo do mês com comparação; modo 50/30/20 opcional; importação do histórico da planilha `.xlsx` com prévia e sem duplicar ao reimportar.
- **Fatura, conferência e a receber (fase 4, HU-18 a HU-23):** importação do PDF da fatura (processado em memória e descartado), conferência item a item, fechar e reabrir a fatura, e a tela de quanto cada responsável deve, com acertos.
- **Reserva, relatórios e conta (fase 5, HU-24, HU-26, HU-27):** saldo e meta da reserva (em valor ou percentual) com evolução de 12 meses, relatório anual com CSV, exportação dos dados em JSON e exclusão da própria conta.
- **Contrato da API:** `docs/api/openapi.json` (OpenAPI 3.1, 94 operações) gerado das rotas e dos schemas zod, com teste que falha se ele ficar desatualizado ou se uma rota ficar pública sem querer (ADR-12).
- **Documentação:** 12 ADRs em `docs/adr/`, modelo de dados com diagrama ER em `docs/09-modelo-de-dados.md`, registro de segurança das dependências e capturas de tela geradas por `bun run telas`.
- **Testes:** mais de 1.500 testes automatizados (unidade da API e do web, integração contra Oracle Free real com isolamento entre usuários em cada endpoint, e ponta a ponta com Playwright e axe).

### Alterado

- `react-router-dom` 6.30.6 → 7.18.7; as flags `future` do v6 foram removidas. O pacote inicial passou de ~133 para ~138 KB gzip (limite de 200 KB na CI).
- `docs/06-arquitetura.md` agora marca como **planejado** o que o código ainda não tem (leitores de fatura por emissor, fallback com IA, TOTP, testes de carga) e deixou de citar `Specification`, `infra/llm`, EdDSA e a pasta `pwa/`, que não existem.
- Arquivos de configuração do IDE (`.idea/`) saíram do versionamento.

### Segurança

- Corrigida a vulnerabilidade alta de `react-router` (ReDoS em `matchPath`/`matchRoutes`) e a alta de `unzipper` (Zip Slip, via `exceljs`, caminho não alcançado pelo app); `uuid` também atualizado via `overrides`.
- A CI passou a rodar `bun audit --audit-level=high`. Restam 4 avisos moderados de `glob` e `minimatch` no `archiver`, aceitos e justificados em [`docs/seguranca-dependencias.md`](docs/seguranca-dependencias.md).

### Limitações conhecidas

- Há um leitor de fatura genérico; leitores específicos de C6, PicPay e Mercado Pago aguardam PDFs reais (Q-01).
- Leitura de fatura com IA e login em duas etapas (TOTP) não foram implementados.
- Sem modo offline e sem demonstração publicada.

[Não lançado]: https://github.com/PedroWC/mywallet/compare/v2.2.0...HEAD
[2.2.0]: https://github.com/PedroWC/mywallet/compare/v2.1.0...v2.2.0
[2.1.0]: https://github.com/PedroWC/mywallet/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/PedroWC/mywallet/compare/v1.0.0...v2.0.0
[1.0.0]: https://github.com/PedroWC/mywallet/releases/tag/v1.0.0
