#!/bin/bash
# Teste de ponta a ponta de restaurar-teste.sh (M-05, CA-10, CA-11, CA-12). Precisa de Docker: roda tudo
# dentro de um contêiner postgres:18.7-alpine (o mesmo do serviço `backup`), com um PostgreSQL de origem
# que recebe as migrações reais, gera o dump e depois o restaura.
set -euo pipefail
RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
IMAGEM="${IMAGEM_POSTGRES:-postgres:18.7-alpine}"

docker run --rm --entrypoint bash -v "$RAIZ:/repo:ro" "$IMAGEM" /repo/docker/backup/interno-restauracao.sh
