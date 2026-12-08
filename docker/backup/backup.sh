#!/bin/bash
# Backup do schema do app via Data Pump (RNF-23).
# Uso: backup.sh          -> laço diário às 03:00 (TZ)
#      backup.sh agora    -> uma execução imediata
set -uo pipefail

DIR_DUMPS="${BACKUP_DIR:-/opt/oracle/admin/FREE/dpdump}"
RETENCAO_DIAS="${BACKUP_RETENCAO_DIAS:-30}"
HORA_ALVO="${BACKUP_HORA:-03:00}"
CONEXAO="${APP_USER}/${APP_USER_PASSWORD}@${ORACLE_HOST:-oracle}:1521/FREEPDB1"

PARFILE_ATUAL=""

limpar_parfile() {
  if [ -n "${PARFILE_ATUAL:-}" ]; then
    rm -f "${PARFILE_ATUAL}"
    PARFILE_ATUAL=""
  fi
}

# Configurado uma vez: o parfile (contém a senha) some em qualquer saída.
trap limpar_parfile EXIT
trap 'limpar_parfile; exit 130' INT
trap 'limpar_parfile; exit 143' TERM

executar_backup() {
  local carimbo base dump status=0
  carimbo="$(date +%Y%m%d_%H%M%S)"
  base="extrato_${carimbo}"
  echo "[backup] iniciando ${base}"
  # Senha fora do argv: parfile temporário (600), removido em todos os caminhos.
  PARFILE_ATUAL="$(mktemp)"
  chmod 600 "${PARFILE_ATUAL}"
  cat > "${PARFILE_ATUAL}" <<PAR
userid=${CONEXAO}
schemas=${APP_USER}
directory=DATA_PUMP_DIR
dumpfile=${base}.dmp
logfile=${base}.log
reuse_dumpfiles=yes
PAR
  if ! expdp parfile="${PARFILE_ATUAL}"; then
    limpar_parfile
    echo "[backup] ERRO: expdp falhou" >&2
    return 1
  fi
  limpar_parfile
  # O DATA_PUMP_DIR do PDB é uma subpasta de DIR_DUMPS; localiza o arquivo gerado.
  dump="$(find "${DIR_DUMPS}" -type f -name "${base}.dmp" | head -n 1)"
  if [ -z "${dump}" ]; then
    echo "[backup] ERRO: dump ${base}.dmp não encontrado em ${DIR_DUMPS}" >&2
    return 1
  fi
  echo "[backup] dump criado: ${dump} ($(du -h "${dump}" | cut -f1))"
  find "${DIR_DUMPS}" -type f \( -name 'extrato_*.dmp' -o -name 'extrato_*.log' \) \
    -mtime "+${RETENCAO_DIAS}" -print -delete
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
  alvo="$(date -d "today ${HORA_ALVO}" +%s)"
  if [ "${alvo}" -le "${agora}" ]; then
    alvo="$(date -d "tomorrow ${HORA_ALVO}" +%s)"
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
  sleep "${espera}"
  executar_backup || true
done
