#!/bin/bash
# Copia um dump para outro servidor por SSH (T2-O6, E4). Use em BACKUP_COPIA_CMD: /copia-rsync.sh "$1"
#  COPIA_DESTINO  usuario@servidor:/diretorio (obrigatória)
#  COPIA_PORTA    porta do SSH (padrão 22)
#  COPIA_SSH_DIR  diretório com id_ed25519 e known_hosts (padrão /ssh, volume `backup_ssh`)
# Só fala com servidor já presente em known_hosts. O passo a passo está em docs/operacao.md.
set -euo pipefail

falhar() { echo "[copia] ERRO: $1" >&2; exit 1; }

DUMP="${1:-}"
DESTINO="${COPIA_DESTINO:-}"
PORTA="${COPIA_PORTA:-22}"
SSH_DIR="${COPIA_SSH_DIR:-/ssh}"

[ -f "$DUMP" ] || falhar "dump não encontrado"
[ -n "$DESTINO" ] || falhar "defina COPIA_DESTINO (usuario@servidor:/diretorio)"
[[ "$PORTA" =~ ^[0-9]+$ ]] || falhar "COPIA_PORTA precisa ser um número"
for f in id_ed25519 known_hosts; do
  [ -r "$SSH_DIR/$f" ] || falhar "falta a chave ou o known_hosts em $SSH_DIR/$f"
done
# A imagem do PostgreSQL não traz rsync nem ssh; a cópia já depende de rede.
if ! command -v rsync >/dev/null || ! command -v ssh >/dev/null; then
  apk add --no-cache --quiet rsync openssh-client-default || falhar "não foi possível instalar rsync e ssh"
fi

# O rsync grava com nome temporário e renomeia no fim: o destino nunca mostra um dump pela metade.
rsync --times --perms --chmod=F600 --timeout=120 \
  -e "ssh -i $SSH_DIR/id_ed25519 -p $PORTA -o UserKnownHostsFile=$SSH_DIR/known_hosts -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20" \
  "$DUMP" "${DESTINO%/}/"
echo "[copia] $(basename "$DUMP") copiado para fora do servidor"
