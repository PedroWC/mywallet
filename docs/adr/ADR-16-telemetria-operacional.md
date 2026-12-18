# ADR-16: Telemetria operacional (falhas do navegador, caso de uso e consulta lenta) e imagens publicadas

- **Status:** Aceito
- **Data:** 2026-12-18
- **Relacionados:** M-05, M-14, O-02, O-03 (`docs/melhorias.md`), RNF-09, RNF-11, RNF-31, ADR-13

## Contexto

O app roda num servidor único, sem painel de erros. Falha do navegador não chegava a ninguém, casos de uso não deixavam rastro no log, consulta lenta era invisível e o deploy construía a imagem no próprio servidor, sem volta fácil.

## Decisão

1. **Módulo `telemetria`** (`POST /api/v1/erros-cliente`, público, 8 KB, 30 por IP em 15 min, idempotente por `id`). A tabela `erro_cliente` **não guarda usuário nem IP**; dados truncados, rota normalizada, retenção de 30 dias. Relato malformado é descartado com 204.
2. **`AsyncLocalStorage` como canal de contexto de observação** (`application/contexto-observacao.ts`): leva o logger da requisição (com `request_id` e `usuario_id`) e o nome do caso de uso até o `BaseUseCase` (uma linha `info` por caso de uso) e o medidor do pool (`warn` `consulta lenta`, limiar `CONSULTA_LENTA_MS`, só 80 caracteres do SQL, nunca parâmetros). Evita mudar a assinatura de dezenas de classes. Fora de requisição não registra nada.
3. **Imagens construídas pela CI e publicadas no GHCR** com a etiqueta do SHA; o servidor faz `pull` (com fallback para build local) e poda para as 3 últimas etiquetas. O repositório é público, então os pacotes também (sem credencial no servidor).
4. **Regra "expandir, depois contrair"** para migrações, já que a volta automática é só de código.

## Alternativas consideradas

- Serviço externo de erros (Sentry etc.): dado fora do servidor e custo; a tabela basta para uma pessoa triar.
- Passar o nome do caso de uso por parâmetro: mudaria todas as assinaturas.
- Manter o build no servidor: build pesado no host de produção e artefato diferente do testado.

## Consequências

- Boas: falha do usuário vira dado triável; lentidão e uso ficam visíveis sem custo mensurável (~0,01 ms por consulta); o artefato testado é o que roda.
- Custos: endpoint público exige limite e validação rigorosos; `AsyncLocalStorage` é contexto implícito (fácil de esquecer); pacotes do GHCR precisam ser públicos.
