# Segurança das dependências

A CI roda `bun audit --audit-level=high` em todo push e PR: vulnerabilidade **alta ou crítica bloqueia o merge**. Este documento registra o que foi corrigido, por que há `overrides` no `package.json` e quais avisos moderados foram aceitos.

Estado em 15/12/2026: nenhum aviso alto ou crítico; 4 moderados aceitos (abaixo).

## Correções aplicadas

| Pacote | Aviso | Como foi resolvido |
|---|---|---|
| `react-router` (via `react-router-dom`) | ReDoS em `matchPath`/`matchRoutes` (alta), redirecionamento aberto e outros (moderados) | `react-router-dom` 6.30.6 → 7.18.7 em `apps/web`. As flags `future` (`v7_startTransition`, `v7_relativeSplatPath`) viraram padrão e foram removidas. O pacote inicial passou de ~133 para ~138 KB gzip (limite de 200 KB na CI). |
| `unzipper` (via `exceljs`) | Zip Slip por validação de prefixo de caminho (alta) | `overrides: unzipper 0.12.5`. |
| `uuid` (via `exceljs`) | Falta de verificação de limites de buffer em `v3/v5/v6` (moderada) | `overrides: uuid 11.1.1`. |

### Alcance do `unzipper`

O `exceljs` só usa o `unzipper` em `lib/stream/xlsx/workbook-reader.js`, o leitor em *streaming*. A importação da planilha antiga (`apps/api/src/modules/importing/infra/leitor-exceljs.ts`) usa `wb.xlsx.load(...)`, que lê pelo JSZip. Ou seja, o caminho vulnerável não era alcançado. O `override` fecha o aviso mesmo assim, para não depender dessa distinção. Se o `exceljs` passar a declarar versões próprias dessas dependências, remova os `overrides`.

## Avisos moderados aceitos

| Pacote | Aviso | Por que aceito |
|---|---|---|
| `glob` 7/10/11 e `minimatch` 3/5/9/10 | Negação de serviço por amplificação de padrões e desvio de `ignore` | Entram por `exceljs > archiver > archiver-utils` (e `testcontainers`). O `archiver` só é usado para **gravar** `.xlsx`, o que o app nunca faz com entrada do usuário; só os testes geram planilhas. Os padrões de glob não vêm de entrada externa. Forçar `glob` 11 quebraria a API que o `archiver-utils` 2/3 espera (`glob` 7). |

Reavaliar quando o `exceljs` ou o `archiver` lançarem versões que atualizem essas dependências.

## Ações de CI que publicam imagens (M-05)

O job `imagens` do `ci.yml` tem `packages: write` (só ele) e usa `docker/setup-buildx-action@v3`, `docker/login-action@v3` e `docker/build-push-action@v6`, fixadas por versão maior como as demais ações do repositório (`actions/checkout@v4`). O login no GHCR e a publicação só acontecem em push na `main` e com `verificar` e `scripts` verdes; em PR e em fork a imagem é só construída. O token é o `GITHUB_TOKEN` do próprio fluxo, sem segredo novo. As imagens (`extrato-api` e `extrato-web`, etiqueta = SHA) são públicas porque o repositório é; nelas não há segredo (variáveis só chegam em execução). Reavaliar a fixação por SHA de commit quando o repositório adotar o Dependabot para ações.

## Como revisar

```bash
bun audit                      # lista tudo
bun audit --audit-level=high   # o que a CI cobra
bun outdated                   # versões novas
```

Não use `bun audit fix --latest` sem rodar `bun run test`, `bun run test:int` e o build do web: atualizações de versão maior mudam APIs, como aconteceu com o `react-router`.
