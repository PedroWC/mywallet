# Extrato

**PWA de orçamento pessoal e familiar que substitui a planilha do mês: lança gastos em segundos, gera fixos e parcelas sozinho, confere a fatura do cartão pelo PDF e mostra quanto cada pessoa da casa deve.**

[![CI](https://github.com/PedroWC/mywallet/actions/workflows/ci.yml/badge.svg)](https://github.com/PedroWC/mywallet/actions/workflows/ci.yml)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue.svg)](LICENSE)
![Bun 1.4](https://img.shields.io/badge/Bun-1.4-black?logo=bun)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Oracle Free](https://img.shields.io/badge/Oracle-Free%2023-f80000?logo=oracle&logoColor=white)

## Demonstração

As telas abaixo foram geradas automaticamente com dados fictícios (`bun run telas`), num celular de 390 × 844.

|                                                         Resumo do mês                                                          |                                             Lançamento rápido                                             |                                                       Conferência da fatura                                                        |
| :----------------------------------------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------------------------------------------: |
| <img src="docs/imagens/mes.png" width="240" alt="Resumo do mês com receitas, despesas, saldo e comparação com o mês anterior"> | <img src="docs/imagens/lancamento-rapido.png" width="240" alt="Formulário de novo lançamento preenchido"> | <img src="docs/imagens/fatura-conferencia.png" width="240" alt="Conferência da fatura do cartão com itens casados e divergências"> |
|                                                         **A receber**                                                          |                                                **Reserva**                                                |                                                        **Relatório anual**                                                         |
|                   <img src="docs/imagens/a-receber.png" width="240" alt="Resumo do que um responsável deve">                   |   <img src="docs/imagens/reserva.png" width="240" alt="Saldo da reserva, meta e evolução de 12 meses">    |                           <img src="docs/imagens/anual.png" width="240" alt="Relatório anual mês a mês">                           |
|                                                        **Lançamentos**                                                         |                                           **Fixos e parcelas**                                            |                                                        **Usuários (admin)**                                                        |
|                     <img src="docs/imagens/lancamentos.png" width="240" alt="Lista de lançamentos do mês">                     |         <img src="docs/imagens/fixos-parcelas.png" width="240" alt="Fixos e compras parceladas">          |                      <img src="docs/imagens/admin-usuarios.png" width="240" alt="Administração de usuários">                       |

## O problema

O controle da casa vivia numa planilha com uma aba por mês. Fixos e parcelas eram recopiados à mão ("parcela moto 15"). A mesma coluna misturava quem gastou com o cartão usado. A fatura era conferida linha a linha, marcando "pg". As fórmulas do rodapé quebravam com frequência. E editar célula no celular é ruim.

O Extrato guarda os mesmos dados de forma estruturada, por usuário. As metas: registrar um gasto em até 10 segundos e conferir uma fatura em até 5 minutos.

## Funcionalidades

- **Lançamentos rápidos** de despesa, receita e aporte na reserva, com categoria, responsável e meio de pagamento. Também duplica um lançamento, edita vários de uma vez e exporta o mês em CSV.
- **Fixos e parcelas** gerados sozinhos: a recorrência cria o lançamento do mês e a compra parcelada cria todas as parcelas de uma vez.
- **Competência do cartão:** a compra feita depois do fechamento cai no mês seguinte, como na fatura.
- **Resumo do mês:** receitas, despesas, saldo, por categoria e por responsável, e comparação com o mês anterior. O modo **50/30/20** é opcional; desligado, não aparece em lugar nenhum.
- **Conferência da fatura em PDF:** o PDF é lido no servidor, cada item é casado com os lançamentos e as diferenças aparecem antes de fechar. O arquivo é descartado logo depois.
- **A receber:** quanto cada responsável (Ana, Pai…) deve, com registro de acertos (recebido ou pago) e um resumo pronto para copiar ou enviar pelo celular.
- **Reserva** com saldo, meta em valor ou em percentual da receita e evolução de 12 meses.
- **Relatório anual** mês a mês, com CSV.
- **Importação da planilha antiga** (`.xlsx`) com prévia e sem duplicar ao reimportar.
- **Acesso por convite:** o administrador convida, bloqueia e exclui usuários, mas **não vê os dados financeiros** de ninguém. Cada usuário vê as próprias sessões abertas, exporta os dados em JSON e pode excluir a própria conta.

## Stack e decisões

| Tecnologia                           | Por quê                                                                                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Bun**                              | Runtime, gerenciador de pacotes e test runner num binário só; sobe rápido e roda TypeScript sem build.                                                        |
| **Hono** + zod                       | Rotas pequenas e tipadas; os mesmos schemas zod validam a entrada na API e os formulários no web (`packages/shared`).                                         |
| **Oracle Free** via `oracledb` Thin  | Banco relacional robusto e gratuito, sem cliente nativo instalado. SQL explícito com bind variables, sem ORM (ADR-02): controle total de transações e travas. |
| **Centavos inteiros**                | Dinheiro nunca passa por ponto flutuante; `NUMBER(14,2)` só no banco (ADR-03).                                                                                |
| **React 18 + Vite + TanStack Query** | Telas carregadas sob demanda, cache com invalidação explícita depois de cada mudança; o pacote inicial fica em ~138 KB gzip.                                  |
| **PWA** (`vite-plugin-pwa`)          | Instala no celular como app, sem loja; o modo offline ficou para depois (ADR-08).                                                                             |
| **`jose` + argon2id**                | Access token curto em memória e refresh em cookie `HttpOnly` (ADR-09); senhas com `Bun.password`.                                                             |
| **`unpdf`**                          | Extrai o texto da fatura localmente; nada é enviado a terceiros (ADR-05, ADR-06).                                                                             |
| **Testcontainers + Playwright**      | Integração contra um Oracle de verdade e ponta a ponta num Chromium de celular, com verificação de acessibilidade (axe).                                      |
| **Docker Compose**                   | Oracle, API, nginx e backup diário sobem com um comando.                                                                                                      |

Cada decisão tem o próprio registro em [`docs/adr/`](docs/adr/README.md) (12 ADRs, com contexto, alternativas e consequências). O resumo da arquitetura está em [`docs/06-arquitetura.md`](docs/06-arquitetura.md) e o modelo de dados, com diagrama ER, em [`docs/09-modelo-de-dados.md`](docs/09-modelo-de-dados.md).

## Arquitetura

Monólito modular (ADR-01): um processo, um banco, sete módulos que só conversam por portas.

```mermaid
flowchart LR
    subgraph Navegador["Celular / navegador"]
        PWA["PWA React<br/>TanStack Query"]
    end
    subgraph Servidor["Docker Compose"]
        NGINX["nginx<br/>estáticos + /api"]
        subgraph API["API Bun + Hono"]
            HTTP["http<br/>rotas, zod, RFC 7807"] --> APP["application<br/>casos de uso + Unit of Work"]
            APP --> DOM["domain<br/>regras puras"]
            INFRA["infra<br/>SQL Oracle, PDF, e-mail"] --> DOM
            APP -.portas.-> INFRA
        end
        ORA[("Oracle Free")]
        BKP["backup<br/>Data Pump diário"]
    end
    PWA -->|HTTPS| NGINX --> HTTP
    INFRA --> ORA
    BKP --> ORA
```

- **http → application → domain** e **infra → domain**: o domínio não conhece banco nem HTTP.
- **Módulos:** `identity` (acesso, sessões, auditoria), `registry` (categorias, responsáveis, meios), `ledger` (lançamentos, fixos, parcelas), `budget` (mês, reserva, anual), `statement` (faturas), `settlement` (acertos), `importing` (planilha).
- **Isolamento:** todo SQL filtra pelo `usuario_id` do token. Recurso de outro usuário responde 404, igual ao inexistente, e isso é testado em cada endpoint.
- **Uma transação por caso de uso**; erros de negócio viram `Result` e saem como RFC 7807 com `code` estável.

## Como rodar

Pré-requisitos: **Docker** com ~3 GiB livres para o Oracle e, para o modo de desenvolvimento, **[Bun 1.4](https://bun.sh)**.

```bash
git clone https://github.com/PedroWC/mywallet.git && cd mywallet
cp .env.example .env    # troque senhas e JWT_SECRET (veja abaixo)
```

No `.env`, preencha pelo menos:

| Variável                               | Valor                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------- |
| `ORACLE_PASSWORD`, `APP_USER_PASSWORD` | Senhas só com letras e números.                                                 |
| `APP_USER`                             | Usuário do app no Oracle (ex.: `extrato`).                                      |
| `JWT_SECRET`                           | 32 caracteres ou mais: `openssl rand -base64 48`.                               |
| `DATABASE_URL`                         | Só no modo Bun: `oracle://extrato:<APP_USER_PASSWORD>@localhost:1521/FREEPDB1`. |

E-mail (SMTP), backup externo e proxy são opcionais; todas as variáveis estão comentadas no [`.env.example`](.env.example).

### Com Docker (tudo pronto)

```bash
docker compose up -d --build                # Oracle, API, nginx e backup
curl -fsS http://localhost:8080/health      # {"status":"ok"}
```

Abra **http://localhost:8080**. A primeira subida do Oracle leva alguns minutos; as migrações rodam sozinhas quando a API sobe.

### Com Bun (desenvolvimento)

```bash
bun install
docker compose up -d oracle                 # só o banco; espere "healthy" em docker compose ps
export $(grep -v '^#' .env | xargs)         # NODE_ENV=development no .env
bun run db:migrate
bun run dev                                 # API em :3000, web em :5173 com recarga
```

Abra **http://localhost:5173**.

### Criar usuários

O primeiro acesso é de um **administrador**, criado pela linha de comando. A senha vem de `ADMIN_SENHA` (ou da primeira linha do stdin) e nunca é impressa.

```bash
# Docker
docker compose exec -e ADMIN_SENHA='uma-senha-longa-123' api \
  bun apps/api/src/modules/identity/cli/criar-admin.ts --email voce@exemplo.com --nome "Seu Nome"

# Bun
ADMIN_SENHA='uma-senha-longa-123' bun run admin:criar -- --email voce@exemplo.com --nome "Seu Nome"
```

Se já existe um administrador, o comando recusa; use `--forcar` para criar outro.

Os demais usuários entram **por convite**: em **Mais › Admin › Convites**, informe o e-mail e envie. Com SMTP configurado o convite vai por e-mail; sem SMTP, a tela mostra o link para copiar e mandar ao convidado. O mesmo vale para redefinir senha (**Mais › Admin › Usuários**).

### Outros comandos úteis

| Comando                                           | Para quê                                                                                                                                                                                       |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run onboarding:garantir`                     | Cria titular, "Conta própria" e as 12 categorias sugeridas para usuários antigos (idempotente). Docker: `docker compose exec api bun apps/api/src/modules/registry/cli/garantir-onboarding.ts` |
| `bun run db:expurgar`                             | Remove chaves de idempotência com mais de 30 dias (a API já faz isso uma vez por dia).                                                                                                         |
| `docker compose run --rm backup /backup.sh agora` | Backup do banco com Data Pump agora (o automático roda às 03:00).                                                                                                                              |
| `docker compose logs -f api`                      | Acompanha os logs da API (sem senhas, tokens ou valores).                                                                                                                                      |
| `git pull && docker compose up -d --build`        | Atualiza; as migrações rodam sozinhas.                                                                                                                                                         |
| `bun run telas`                                   | Regenera as imagens deste README com dados fictícios.                                                                                                                                          |
| `docker compose down`                             | Para tudo (os dados ficam no volume `oracle-dados`).                                                                                                                                           |

Implantação em servidor com TLS, restauração de backup e recuperação de migração estão em [`docs/operacao.md`](docs/operacao.md). Para hospedar no Railway (1 vCPU, 0,5 GB de RAM) com o banco no Oracle Autonomous Database Always Free, veja [`docs/deploy-railway.md`](docs/deploy-railway.md).

## Como testar

```bash
bun run lint && bun run typecheck && bun run test
```

| Suíte         | Comando            | O que cobre                                                                                                    |
| ------------- | ------------------ | -------------------------------------------------------------------------------------------------------------- |
| Unidade       | `bun run test`     | ~600 testes da API e do domínio + ~460 do web (Testing Library).                                               |
| Integração    | `bun run test:int` | ~440 testes contra um Oracle Free real (Testcontainers), incluindo isolamento entre usuários em cada endpoint. |
| Ponta a ponta | `bun run test:e2e` | Playwright num Chromium 390 × 844, com axe; sobe Oracle, API e web sozinho.                                    |

Antes do primeiro e2e: `bunx playwright install chromium`. Não rode `test:int` e `test:e2e` ao mesmo tempo (são dois Oracles). A CI roda tudo, mais build, limite de tamanho do bundle, gitleaks e Lighthouse (performance e acessibilidade ≥ 0,9).

## Documentação da API

O contrato OpenAPI 3.1 está em [`docs/api/openapi.json`](docs/api/openapi.json): 94 operações, com corpo, consulta, parâmetros, exigência de login ou de administrador e erros em Problem Details. Abra no [Swagger Editor](https://editor.swagger.io), no Insomnia ou no Postman.

Ele é **gerado do código**: caminhos, parâmetros e corpos saem das rotas e dos mesmos schemas zod que o servidor aplica, e só os resumos ficam em [`catalogo.ts`](apps/api/src/infra/http/openapi/catalogo.ts). Depois de mudar uma rota, rode `bun run openapi`; a suíte (`bun run test`) falha se o arquivo estiver desatualizado, se uma rota não tiver entrada no catálogo ou se uma rota ficar pública sem querer. Os corpos das respostas de sucesso ainda não têm schema: o formato está nos DTOs de `packages/shared/src/<módulo>/dtos.ts`.

## Estrutura de pastas

```text
mywallet/
├── apps/
│   ├── api/                    # API Bun + Hono
│   │   ├── src/
│   │   │   ├── modules/        # identity, registry, ledger, budget, statement, settlement, importing
│   │   │   │   └── <modulo>/{domain,application,infra,http}/
│   │   │   ├── shared-kernel/  # Result, Centavos, Competencia, relógio
│   │   │   ├── infra/          # Oracle (pool, migrações, UoW), HTTP, e-mail
│   │   │   └── main.ts
│   │   └── test/               # integração (Testcontainers) e apoio
│   └── web/                    # PWA React + Vite
│       ├── src/{app,features,components,lib}/
│       ├── e2e/                # specs Playwright
│       └── telas/              # captura das imagens do README
├── packages/shared/            # schemas zod e tipos de contrato API ↔ web
├── db/migrations/              # 001_schema.sql, 002_… (versionadas, nunca editadas)
├── docker/                     # Dockerfiles, nginx, backup, init do Oracle
├── docs/                       # especificação, ADRs (docs/adr), modelo de dados e contrato OpenAPI (docs/api)
├── scripts/                    # e2e, captura de telas
├── CHANGELOG.md                # histórico de versões
├── CONTRIBUTING.md             # fluxo de branch, PR e definição de pronto
└── docker-compose.yml
```

## Roadmap e limitações conhecidas

O MVP (fases 0 a 5) está completo. Ficaram de fora, por decisão:

- **Login em duas etapas (TOTP):** muda o fluxo de login e exige segredo cifrado e códigos de recuperação.
- **Leitura de fatura por banco:** há um leitor genérico (`dd/mm descrição valor`); leitores específicos de C6, PicPay e Mercado Pago aguardam faturas de exemplo.
- **Leitura de fatura com IA:** prevista como alternativa opcional, não habilitada.
- **Modo offline** e **importação de extrato** OFX/CSV para Pix e débito.
- **Open Finance**, investimentos e múltiplas moedas estão fora do escopo.

Limitações e riscos aceitos:

- Feito para **uma instância** (família ou poucos usuários): limites de requisição ficam em memória.
- O administrador exclui um usuário confirmando o e-mail dele, sem pedir a própria senha de novo; quem roubar uma sessão de admin tem ~15 minutos para fazer estrago.
- Errar a senha de propósito na exclusão de conta conta para o bloqueio de login (15 min), mesmo com uma sessão roubada.
- Se uma migração falhar no meio, a recuperação é manual (o DDL do Oracle faz commit implícito); veja [`docs/operacao.md`](docs/operacao.md).

## Licença e contato

Distribuído sob a licença [MIT](LICENSE).

Feito por **Pedro Carvalhaes** ([@PedroWC](https://github.com/PedroWC)). Sugestões e problemas: abra uma [issue](https://github.com/PedroWC/mywallet/issues). Para contribuir, veja o [CONTRIBUTING](CONTRIBUTING.md); o histórico de versões está no [CHANGELOG](CHANGELOG.md).
