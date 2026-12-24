#!/bin/bash
# Backup do banco do app com pg_dump, formato custom (RNF-23).
# Uso: backup.sh          -> laço diário às 03:00 (TZ), com teste de restauração aos domingos
#      backup.sh agora    -> uma execução imediata
# Código de saída de `agora`: 0 ok; 1 o dump falhou; 3 o dump existe mas a cópia externa não está
# configurada (com BACKUP_EXIGE_COPIA=true) ou falhou. O deploy tolera o 3 e avisa (M-05).
# A conexão vem de PGHOST, PGUSER, PGPASSWORD e PGDATABASE (a senha não vai para o argv).
set -uo pipefail
umask 077

DIR_DUMPS="${BACKUP_DIR:-/backups}"
RETENCAO_DIAS="${BACKUP_RETENCAO_DIAS:-30}"
HORA_ALVO="${BACKUP_HORA:-03:00}"
EXIGE_COPIA="${BACKUP_EXIGE_COPIA:-true}"
# Volume que a API lê (só o marcador da cópia externa, nunca os dumps). Vazio: não publica.
DIR_ESTADO="${BACKUP_ESTADO_DIR:-}"
RESTAURAR="${BACKUP_RESTAURAR_CMD:-/restaurar-teste.sh}"

PARCIAL=""
# Parar o container no meio do pg_dump não deixa arquivo parcial no volume.
limpar_parcial() { [ -z "${PARCIAL}" ] || rm -f "${PARCIAL}"; }

# Marcadores lidos por saude.sh: segundos desde a época, escritos de forma atômica.
gravar_marcador() {
  printf '%s\n' "$(date +%s)" > "${DIR_DUMPS}/$1.tmp" && mv "${DIR_DUMPS}/$1.tmp" "${DIR_DUMPS}/$1"
}
# A API roda com outro usuário: só este arquivo fica legível para todos (o umask 077 vale para o resto).
publicar_copia_externa() {
  [ -n "${DIR_ESTADO}" ] || return 0
  cp "${DIR_DUMPS}/ultimo_ok_externo" "${DIR_ESTADO}/ultimo_ok_externo.tmp" &&
    chmod 644 "${DIR_ESTADO}/ultimo_ok_externo.tmp" &&
    mv "${DIR_ESTADO}/ultimo_ok_externo.tmp" "${DIR_ESTADO}/ultimo_ok_externo" ||
    echo "[backup] AVISO: marcador da API não foi gravado" >&2
}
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
  [ -e "${DIR_DUMPS}/primeiro_dump" ] || gravar_marcador primeiro_dump
  echo "[backup] dump criado: ${dump} ($(du -h "${dump}" | cut -f1))"
  find "${DIR_DUMPS}" -type f \( -name 'extrato_*.dump' -o -name 'extrato_*.parcial' \) -mtime "+${RETENCAO_DIAS}" -print -delete
  if [ -n "${BACKUP_COPIA_CMD:-}" ]; then
    echo "[backup] copiando para fora do servidor"
    if bash -c "${BACKUP_COPIA_CMD}" -- "${dump}"; then
      gravar_marcador ultimo_ok_externo
      publicar_copia_externa
    else
      echo "[backup] ERRO: cópia externa falhou" >&2
      status=3
    fi
  elif [ "${EXIGE_COPIA}" = "true" ]; then
    echo "[backup] ERRO: cópia externa não configurada (defina BACKUP_COPIA_CMD)" >&2
    status=3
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
  # Aos domingos prova que o dump mais recente restaura (M-05); falha só aparece no log e na saúde.
  if [ "$(date +%u)" = 7 ] && [ -x "${RESTAURAR}" ]; then
    "${RESTAURAR}" || echo "[backup] ERRO: teste de restauração falhou" >&2
  fi
done
