# Changelog

Todas as mudanças relevantes deste projeto. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

Os identificadores `HU-`, `RF-` e `RN-` vêm da especificação em [`docs/`](docs/README.md).

## [Não lançado]

### Adicionado

- **Deploy no Railway:** `DATABASE_URL` aceita `oracles://` (TLS sem wallet, para o Oracle Autonomous Database), `HOST` opcional para a interface de escuta, nginx com `PORT`, `API_UPSTREAM` e resolver parametrizados, imagem da API que migra antes de subir, guia `docs/deploy-railway.md` e ADR-13.

### Alterado

- Redesenho visual e de usabilidade do frontend (marca única em teal, barra inferior com ícones, resumo do mês, lançamentos e conferência de fatura) e correções de acessibilidade (foco e bordas com contraste, título por rota).

### Corrigido

- A `Idempotency-Key` não depende mais de `crypto.randomUUID`, que não existe em HTTP pela rede local; o salvar de lançamento falhava no celular.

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

[Não lançado]: https://github.com/PedroWC/mywallet/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/PedroWC/mywallet/releases/tag/v1.0.0
