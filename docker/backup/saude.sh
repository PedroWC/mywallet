#!/bin/sh
# Healthcheck do serviço `backup` (M-05): lê os marcadores que o backup.sh e o restaurar-teste.sh gravam.
#  - ultimo_ok_externo: a última cópia fora do servidor tem de ter até 36 h (se BACKUP_EXIGE_COPIA=true);
#  - ultimo_restore_ok: a última restauração testada tem de ter até 8 dias; sem nenhuma, vale a carência
#    de 8 dias a partir do primeiro dump (marcador primeiro_dump).
# Cada marcador guarda os segundos desde a época. Sai com 1 e diz o motivo se algo está atrasado.
DIR="${BACKUP_DIR:-/backups}"
EXIGE="${BACKUP_EXIGE_COPIA:-true}"
AGORA=$(date +%s)
PROBLEMAS=0

# idade em segundos do marcador $1, ou vazio se não existe ou não é número
idade() {
  [ -f "$DIR/$1" ] || return 0
  valor=$(head -n 1 "$DIR/$1")
  case "$valor" in
    '' | *[!0-9]*) return 0 ;;
  esac
  echo $((AGORA - valor))
}

if [ "$EXIGE" = "true" ]; then
  i=$(idade ultimo_ok_externo)
  if [ -z "$i" ]; then
    echo "backup externo: nenhuma cópia fora do servidor registrada"
    PROBLEMAS=1
  elif [ "$i" -gt $((36 * 3600)) ]; then
    echo "backup externo: última cópia há $((i / 3600)) h (limite 36 h)"
    PROBLEMAS=1
  fi
fi

i=$(idade ultimo_restore_ok)
if [ -n "$i" ]; then
  if [ "$i" -gt $((8 * 86400)) ]; then
    echo "restauração testada: última há $((i / 86400)) dias (limite 8)"
    PROBLEMAS=1
  fi
else
  p=$(idade primeiro_dump)
  if [ -n "$p" ] && [ "$p" -gt $((8 * 86400)) ]; then
    echo "restauração testada: nenhuma registrada em $((p / 86400)) dias"
    PROBLEMAS=1
  fi
fi

exit "$PROBLEMAS"
