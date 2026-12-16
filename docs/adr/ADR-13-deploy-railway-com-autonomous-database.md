# ADR-13: Deploy no Railway com Oracle Autonomous Database (Always Free)

- **Status:** Aceito
- **Data:** 2026-12-16
- **Relacionados:** ADR-11, ADR-09, RNF-06, `docs/deploy-railway.md`

## Contexto

O alvo de hospedagem tem 1 vCPU, 0,5 GB de RAM e 0,5 GB de volume. O Oracle Free em contêiner (ADR-11) exige cerca de 3 GiB de memória livre só para subir e vários GB de disco; não cabe nesses limites. A API (Bun) e o nginx cabem com folga.

## Decisão

No Railway rodam só dois serviços, **api** e **web**. O banco passa a ser o **Oracle Autonomous Database Always Free**, gerenciado, fora do Railway, acessado por TLS sem wallet.

- `DATABASE_URL` aceita o esquema `oracles://usuario:senha@host:porta/servico` (porta padrão 1522). `parseDatabaseUrl` monta o descriptor `tcps` com `ssl_server_dn_match=yes`, porque o modo Thin ignora parâmetros TLS num Easy Connect. O esquema `oracle://` continua igual (Compose e testes).
- O nginx deixa de ter o upstream fixo: `API_UPSTREAM` (nome do serviço na rede privada), `PORT` (injetada pelo Railway) e o resolver (`NGINX_LOCAL_RESOLVERS`, lido do `/etc/resolv.conf`) são parametrizados. O `proxy_pass` usa variável para resolver o nome a cada requisição e sobreviver a um redeploy da API.
- A imagem da API migra o banco e sobe (`CMD` do Dockerfile), já que o Railway não lê o `command` do Compose.
- `HOST` opcional controla a interface de escuta da API (`::` se a rede privada for só IPv6).
- Configuração por Dockerfile e variáveis, descrita em `docs/deploy-railway.md`. Não usamos `railway.json` (marcado como obsoleto pelo Railway) nem `.railway/railway.ts` (exige instalar um pacote e não é aplicado no deploy).

O Compose local continua com Oracle Free em contêiner e não muda de comportamento.

## Alternativas consideradas

- **Oracle Free em contêiner no Railway:** inviável com 0,5 GB de RAM e 0,5 GB de volume.
- **Oracle Free em um VPS de 2 GB ou mais:** mantém o contêiner, mas é uma máquina a administrar (patches, backup, firewall).
- **Trocar de banco (PostgreSQL):** contraria a premissa P-07 e reescreve SQL e migrações.

## Consequências

**Boas**

- Cabe nos limites pedidos; backups e patches do banco ficam com a Oracle.
- Sem alteração no domínio nem nas migrações; só na borda de conexão.

**Custos e riscos**

- Latência de rede a cada consulta (API no Railway, banco na Oracle Cloud); escolha a região mais próxima.
- O Always Free tem limites (sessões simultâneas, armazenamento) e pode ser parado por inatividade; confira as regras vigentes no console.
- Exige desligar o mTLS no Autonomous e restringir o acesso por ACL; o IP de saída do Railway não é fixo (veja o guia).
- O Always Free não é validado por nenhum teste automatizado deste repositório: a conexão `oracles://` e as migrações no Autonomous precisam ser conferidas no primeiro deploy.

## Evidência no código

- `apps/api/src/infra/oracle/conexao.ts` e `conexao.test.ts`
- `docker/web.Dockerfile`, `docker/nginx.conf.template`, `docker/api.Dockerfile`
