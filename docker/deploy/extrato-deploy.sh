#!/bin/bash
# Instalado em /usr/local/bin/extrato-deploy pelo root e chamado pela chave de deploy
# (`command=` no authorized_keys), que não consegue rodar outra coisa. Recebe o código
# da main como um tar no stdin, troca os arquivos de /opt/extrato (menos o .env) e sobe.
set -euo pipefail

DESTINO=/opt/extrato
recebido=$(mktemp -d)
trap 'rm -rf "$recebido"' EXIT

tar -x -C "$recebido"
[ -f "$recebido/docker-compose.yml" ] || { echo "pacote sem docker-compose.yml" >&2; exit 1; }

# --delete tira o que saiu do repositório (ex.: migrações antigas); o .env fica.
rsync -a --delete --exclude=/.env "$recebido"/ "$DESTINO"/
cd "$DESTINO"

# Backup antes de subir, porque as migrações rodam na partida da API.
if docker compose ps --status running --services | grep -qx postgres; then
  docker compose run --rm -T backup /backup.sh agora
fi

# Constrói com os containers antigos ainda no ar; a indisponibilidade é só a troca.
docker compose build
docker compose up -d --wait --remove-orphans
docker compose ps --format '{{.Service}} {{.Status}}'
curl -fsS http://127.0.0.1:8080/health
echo
