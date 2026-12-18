#!/bin/bash
# Testa backup.sh e saude.sh com `pg_dump` falso (M-05, CA-08, CA-09).
set -uo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RAIZ="$(mktemp -d)"
trap 'rm -rf "$RAIZ"' EXIT
FALHAS=0

mkdir -p "$RAIZ/bin"
cat > "$RAIZ/bin/pg_dump" <<'DOC'
#!/bin/bash
# Grava um arquivo no --file=... como o pg_dump real faria.
for a in "$@"; do case "$a" in --file=*) echo "dump falso" > "${a#--file=}" ;; esac; done
[ "${FAKE_DUMP_FALHA-}" = 1 ] && exit 1
exit 0
DOC
chmod +x "$RAIZ/bin/pg_dump"

verificar() { local desc="$1"; shift; if "$@"; then echo "ok   $desc"; else echo "FALHA $desc"; FALHAS=$((FALHAS + 1)); fi; }
igual() { [ "$1" = "$2" ]; }
contem() { grep -qF -- "$2" <<< "$1"; }

# Roda `backup.sh agora` num diretório novo; deixa o status em $COD e a saída em $SAIDA.
backup() {
  D="$(mktemp -d "$RAIZ/dump.XXXXXX")"
  EXT="$(mktemp -d "$RAIZ/ext.XXXXXX")"
  COD=0
  SAIDA="$(PATH="$RAIZ/bin:$PATH" BACKUP_DIR="$D" EXTERNO="$EXT" "$@" bash "$AQUI/backup.sh" agora 2>&1)" || COD=$?
}

# --- CA-08: cópia exigida e não configurada
backup env BACKUP_EXIGE_COPIA=true BACKUP_COPIA_CMD=
verificar "CA-08 sai com 3 (cópia externa)" igual "$COD" 3
verificar "CA-08 o dump local existe" bash -c "ls '$D'/extrato_*.dump >/dev/null 2>&1"
verificar "CA-08 registra o erro" contem "$SAIDA" "ERRO: cópia externa não configurada"
verificar "CA-08 sem marcador externo" bash -c "[ ! -e '$D/ultimo_ok_externo' ]"

# --- cópia externa bem-sucedida
backup env BACKUP_EXIGE_COPIA=true 'BACKUP_COPIA_CMD=cp "$1" "$EXTERNO"/'
verificar "cópia ok: sai com 0" igual "$COD" 0
verificar "cópia ok: o arquivo foi copiado" bash -c "ls '$EXT'/extrato_*.dump >/dev/null 2>&1"
verificar "cópia ok: marcador externo gravado" bash -c "[ \$(( \$(date +%s) - \$(cat '$D/ultimo_ok_externo') )) -lt 60 ]"
verificar "cópia ok: marca o primeiro dump" bash -c "[ -s '$D/primeiro_dump' ]"

# --- cópia que falha não atualiza o marcador
backup env BACKUP_EXIGE_COPIA=true 'BACKUP_COPIA_CMD=false'
verificar "cópia falha: sai com 3" igual "$COD" 3
verificar "cópia falha: sem marcador externo" bash -c "[ ! -e '$D/ultimo_ok_externo' ]"

# --- ambiente local: sem cópia e sem exigir
backup env BACKUP_EXIGE_COPIA=false BACKUP_COPIA_CMD=
verificar "sem exigir: sai com 0" igual "$COD" 0

# --- falha do pg_dump é erro do dump, não da cópia
backup env FAKE_DUMP_FALHA=1 BACKUP_EXIGE_COPIA=false
verificar "pg_dump falho: sai com 1" igual "$COD" 1
verificar "pg_dump falho: não deixa arquivo" bash -c "! ls '$D'/extrato_* >/dev/null 2>&1"

# --- CA-09: saúde
saude() { # args: ambiente...; usa $D
  COD=0
  SAIDA="$(env BACKUP_DIR="$D" "$@" sh "$AQUI/saude.sh" 2>&1)" || COD=$?
}
agora=$(date +%s)
D="$(mktemp -d "$RAIZ/saude.XXXXXX")"
echo $((agora - 3600)) > "$D/ultimo_ok_externo"
saude BACKUP_EXIGE_COPIA=true
verificar "CA-09 cópia de 1 h: saudável" igual "$COD" 0
echo $((agora - 40 * 3600)) > "$D/ultimo_ok_externo"
saude BACKUP_EXIGE_COPIA=true
verificar "CA-09 cópia de 40 h: não saudável" igual "$COD" 1
verificar "CA-09 diz o motivo" contem "$SAIDA" "backup externo"
rm "$D/ultimo_ok_externo"
saude BACKUP_EXIGE_COPIA=true
verificar "CA-09 sem marcador externo: não saudável" igual "$COD" 1
saude BACKUP_EXIGE_COPIA=false
verificar "CA-09 sem exigir cópia: saudável" igual "$COD" 0
# restauração: marcador velho
echo $((agora - 3600)) > "$D/ultimo_ok_externo"
echo $((agora - 9 * 86400)) > "$D/ultimo_restore_ok"
saude BACKUP_EXIGE_COPIA=true
verificar "CA-09 restauração de 9 dias: não saudável" igual "$COD" 1
echo $((agora - 2 * 86400)) > "$D/ultimo_restore_ok"
saude BACKUP_EXIGE_COPIA=true
verificar "CA-09 restauração de 2 dias: saudável" igual "$COD" 0
# nunca restaurou, mas o primeiro dump é recente (carência)
rm "$D/ultimo_restore_ok"; echo $((agora - 86400)) > "$D/primeiro_dump"
saude BACKUP_EXIGE_COPIA=true
verificar "CA-09 sem restauração, primeiro dump de 1 dia: saudável (carência)" igual "$COD" 0
echo $((agora - 9 * 86400)) > "$D/primeiro_dump"
saude BACKUP_EXIGE_COPIA=true
verificar "CA-09 sem restauração, primeiro dump de 9 dias: não saudável" igual "$COD" 1

echo
if [ "$FALHAS" -ne 0 ]; then echo "$FALHAS verificação(ões) falharam"; exit 1; fi
echo "todas as verificações passaram"
