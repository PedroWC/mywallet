# ADR-06: Descartar o PDF depois da extração

- **Status:** Aceito
- **Data:** 2026-12-07 (registro retroativo, escrito em 2026-12-15)
- **Relacionados:** ADR-05, D-06, RN-FAT-18, RNF-09, RNF-11

## Contexto

Guardar o arquivo da fatura aumenta o que um vazamento expõe e obriga a definir retenção e criptografia de arquivo. O que o usuário precisa ver depois são os itens e a conferência.

## Decisão

O PDF e a senha chegam por `multipart/form-data`, ficam só em memória durante o processamento e são descartados. O banco guarda os itens extraídos e o **hash SHA-256** do arquivo (para reconhecer reimportação). Nada do arquivo, do nome ou da senha vai ao log; só contagens.

## Alternativas consideradas

- **Guardar o PDF (disco ou objeto):** permitiria reprocessar, mas amplia a superfície de dados sensíveis.

## Consequências

**Boas**

- Menos dados sensíveis em repouso; backup menor.
- A reimportação da mesma fatura é detectada pelo hash.

**Custos e riscos**

- Não dá para reprocessar com um parser melhor sem o usuário enviar o PDF de novo.
- O app não consegue mostrar o PDF original ao conferir um item.

## Evidência no código

- `apps/api/src/modules/statement/http/rotas.ts` (`lerUpload`, comentário sobre RN-FAT-18)
- `db/migrations/001_schema.sql` (`fatura.hash_arquivo`, `uq_fatura_hash`)
