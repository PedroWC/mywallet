#!/bin/bash
# Backup do banco do app com pg_dump, formato custom (RNF-23).
# Uso: backup.sh          -> laço diário às 03:00 (TZ)
#      backup.sh agora    -> uma execução imediata
# A conexão vem de PGHOST, PGUSER, PGPASSWORD e PGDATABASE (a senha não vai para o argv).
set -uo pipefail
umask 077

DIR_DUMPS="${BACKUP_DIR:-/backups}"
RETENCAO_DIAS="${BACKUP_RETENCAO_DIAS:-30}"
HORA_ALVO="${BACKUP_HORA:-03:00}"

PARCIAL=""
# Parar o container no meio do pg_dump não deixa arquivo parcial no volume.
limpar_parcial() { [ -z "${PARCIAL}" ] || rm -f "${PARCIAL}"; }
trap limpar_parcial EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

executar_backup() {
  local dump status=0
  dump="${DIR_DUMPS}/extrato_$(date +%Y%m%d_%H%M%S).dump"
  echo "[backup] iniciando ${dump}"
  # Grava com outro nome e renomeia no fim: um dump incompleto nunca parece válido.
  PARCIAL="${dump}.parcial"
  if ! pg_dump --format=custom --file="${PARCIAL}"; then
    limpar_parcial
    echo "[backup] ERRO: pg_dump falhou" >&2
    return 1
  fi
  mv "${PARCIAL}" "${dump}"
  PARCIAL=""
  echo "[backup] dump criado: ${dump} ($(du -h "${dump}" | cut -f1))"
  find "${DIR_DUMPS}" -type f \( -name 'extrato_*.dump' -o -name 'extrato_*.parcial' \) -mtime "+${RETENCAO_DIAS}" -print -delete
  if [ -n "${BACKUP_COPIA_CMD:-}" ]; then
    echo "[backup] copiando para fora do servidor"
    bash -c "${BACKUP_COPIA_CMD}" -- "${dump}" || {
      echo "[backup] ERRO: cópia externa falhou" >&2
      status=1
    }
  fi
  return "${status}"
}

segundos_ate_proxima() {
  local agora alvo
  agora="$(date +%s)"
  # O date do Alpine (busybox) não entende "today"/"tomorrow": monta a data por extenso.
  alvo="$(date -d "$(date +%F) ${HORA_ALVO}" +%s)"
  if [ "${alvo}" -le "${agora}" ]; then
    alvo=$((alvo + 86400))
  fi
  echo $((alvo - agora))
}

if [ "${1:-}" = "agora" ]; then
  executar_backup
  exit $?
fi

while true; do
  espera="$(segundos_ate_proxima)"
  echo "[backup] próxima execução em ${espera}s (${HORA_ALVO} ${TZ:-UTC})"
  sleep "${espera}" &
  wait "$!"
  executar_backup || true
done
