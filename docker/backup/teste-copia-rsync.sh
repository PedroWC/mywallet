#!/bin/bash
# Testa copia-rsync.sh e o marcador para a API com `rsync` e `pg_dump` falsos (T2-O6 CA-B01).
set -uo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RAIZ="$(mktemp -d)"
trap 'rm -rf "$RAIZ"' EXIT
FALHAS=0

mkdir -p "$RAIZ/bin" "$RAIZ/ssh"
touch "$RAIZ/ssh/id_ed25519" "$RAIZ/ssh/known_hosts"
cat > "$RAIZ/bin/pg_dump" <<'DOC'
#!/bin/bash
for a in "$@"; do case "$a" in --file=*) echo "dump falso" > "${a#--file=}" ;; esac; done
DOC
# Copia o penúltimo argumento para $EXTERNO e registra a linha de comando.
cat > "$RAIZ/bin/rsync" <<'DOC'
#!/bin/bash
printf '%s\n' "$@" > "$EXTERNO/argumentos"
[ "${FAKE_RSYNC_FALHA-}" = 1 ] && { echo "destino indisponível" >&2; exit 255; }
cp "${@: -2:1}" "$EXTERNO/"
DOC
printf '#!/bin/bash\nexit 0\n' > "$RAIZ/bin/ssh"
chmod +x "$RAIZ/bin/"*

verificar() { local desc="$1"; shift; if "$@"; then echo "ok   $desc"; else echo "FALHA $desc"; FALHAS=$((FALHAS + 1)); fi; }
igual() { [ "$1" = "$2" ]; }
contem() { grep -qF -- "$2" <<< "$1"; }
modo() { stat -c %a "$1" 2>/dev/null || stat -f %Lp "$1"; }

backup() {
  D="$(mktemp -d "$RAIZ/dump.XXXXXX")"
  EXT="$(mktemp -d "$RAIZ/ext.XXXXXX")"
  EST="$(mktemp -d "$RAIZ/estado.XXXXXX")"
  COD=0
  SAIDA="$(PATH="$RAIZ/bin:$PATH" BACKUP_DIR="$D" BACKUP_ESTADO_DIR="$EST" EXTERNO="$EXT" COPIA_SSH_DIR="$RAIZ/ssh" \
    BACKUP_EXIGE_COPIA=true BACKUP_COPIA_CMD="bash $AQUI/copia-rsync.sh \"\$1\"" \
    env "$@" bash "$AQUI/backup.sh" agora 2>&1)" || COD=$?
}

backup COPIA_DESTINO=copia@destino.exemplo:/backups/extrato COPIA_PORTA=2222
ARGS="$(cat "$EXT/argumentos")"
verificar "T2-O6 CA-B01 destino ok: sai com 0" igual "$COD" 0
verificar "T2-O6 CA-B01 o dump chegou ao destino" bash -c "ls '$EXT'/extrato_*.dump >/dev/null 2>&1"
verificar "T2-O6 CA-B01 marcador gravado em /backups" test -s "$D/ultimo_ok_externo"
verificar "T2-O6 CA-B01 marcador gravado para a API" test -s "$EST/ultimo_ok_externo"
verificar "T2-O6 CA-B01 a API (outro usuário) consegue ler o marcador" igual "$(modo "$EST/ultimo_ok_externo")" 644
verificar "T2-O6 CA-B01 nenhum dump no volume da API" igual "$(ls "$EST")" ultimo_ok_externo
verificar "o dump continua só do dono" igual "$(modo "$(ls "$D"/extrato_*.dump)")" 600
verificar "destino e porta vão para o rsync" bash -c "grep -qxF 'copia@destino.exemplo:/backups/extrato/' '$EXT/argumentos' && grep -qF -- '-p 2222' '$EXT/argumentos'"
verificar "só aceita servidor conhecido" contem "$ARGS" "StrictHostKeyChecking=yes"

backup COPIA_DESTINO=copia@destino.exemplo:/backups FAKE_RSYNC_FALHA=1
verificar "T2-O6 CA-B01 destino indisponível: sai com 3" igual "$COD" 3
verificar "T2-O6 CA-B01 destino indisponível: sem marcador" bash -c "[ ! -e '$D/ultimo_ok_externo' ] && [ ! -e '$EST/ultimo_ok_externo' ]"
verificar "destino indisponível: o dump local fica" bash -c "ls '$D'/extrato_*.dump >/dev/null 2>&1"

backup COPIA_DESTINO=
verificar "sem COPIA_DESTINO: sai com 3" igual "$COD" 3
verificar "sem COPIA_DESTINO: diz o motivo" contem "$SAIDA" "COPIA_DESTINO"

backup COPIA_DESTINO=copia@destino.exemplo:/backups COPIA_SSH_DIR="$RAIZ/nao-existe"
verificar "sem chave: sai com 3" igual "$COD" 3
verificar "sem chave: diz o motivo" contem "$SAIDA" "chave"

backup COPIA_DESTINO=copia@destino.exemplo:/backups COPIA_PORTA='22 -o ProxyCommand=x'
verificar "porta que não é número: sai com 3" igual "$COD" 3

echo
if [ "$FALHAS" -ne 0 ]; then echo "$FALHAS verificação(ões) falharam"; exit 1; fi
echo "todas as verificações passaram"
