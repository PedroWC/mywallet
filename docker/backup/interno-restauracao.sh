#!/bin/bash
# Roda DENTRO do contêiner (chamado por teste-restauracao.sh), como root.
set -uo pipefail
FALHAS=0
verificar() { local desc="$1"; shift; if "$@"; then echo "ok   $desc"; else echo "FALHA $desc"; FALHAS=$((FALHAS + 1)); fi; }

ORIGEM=/tmp/origem
BACKUPS=$(mktemp -d)
mkdir -p "$ORIGEM" && chown postgres "$ORIGEM"
gosu postgres initdb -D "$ORIGEM/dados" --username=postgres --auth=trust \
  --locale-provider=icu --icu-locale=pt-BR --locale=C.UTF-8 > /dev/null
gosu postgres pg_ctl -D "$ORIGEM/dados" -w -l "$ORIGEM/log" \
  -o "-c listen_addresses='' -c unix_socket_directories=$ORIGEM -c port=54330" start > /dev/null
export PGHOST="$ORIGEM" PGPORT=54330 PGUSER=postgres

createdb --template=template0 --locale-provider=icu --icu-locale=pt-BR --locale=C.UTF-8 extrato
# Migrações reais, como o migrador faz (cada arquivo numa transação); a base já cria schema_version.
for f in $(ls /repo/db/migrations/*.sql | sort); do
  psql --quiet --set ON_ERROR_STOP=1 --single-transaction --dbname=extrato --file="$f" > /dev/null || { echo "migração $f falhou"; exit 1; }
done
# Uma linha de dado para provar que o conteúdo (e não só o esquema) volta.
psql --quiet --set ON_ERROR_STOP=1 --dbname=extrato --command \
  "INSERT INTO usuario (email, nome, senha_hash) VALUES ('restauracao@teste.dev', 'Teste', 'x')"
pg_dump --format=custom --file="$BACKUPS/extrato_20261218_030000.dump" extrato
unset PGHOST PGPORT PGUSER

export BACKUP_DIR="$BACKUPS" MIGRACOES_DIR=/repo/db/migrations
RESTAURAR=/repo/docker/backup/restaurar-teste.sh

# CA-10: dump válido
COD=0; SAIDA="$(bash "$RESTAURAR" 2>&1)" || COD=$?
echo "     saída: $SAIDA"
verificar "CA-10 sai com 0" test "$COD" = 0
verificar "CA-10 diz OK" grep -q "OK: schema_version" <<< "$SAIDA"
verificar "CA-10 o usuário inserido voltou (1 usuário lido)" grep -q " 1 usuários" <<< "$SAIDA"
verificar "CA-10 grava ultimo_restore_ok" test -s "$BACKUPS/ultimo_restore_ok"
verificar "CA-10 não deixa diretório temporário" bash -c '! ls -d /tmp/restauracao.* > /dev/null 2>&1'
verificar "CA-10 não deixa servidor temporário" bash -c '! pgrep -f "/tmp/restauracao\." > /dev/null'
verificar "CA-10 o log não traz dado, só contagens" bash -c '! grep -qiE "restauracao@|Teste" <<< "$0"' "$SAIDA"

# CA-11: dump truncado e dump com bytes aleatórios, nunca atualizam o marcador
rm "$BACKUPS/ultimo_restore_ok"
BOM="$BACKUPS/extrato_20261218_030000.dump"
TAM=$(wc -c < "$BOM")
head -c $((TAM / 2)) "$BOM" > "$BACKUPS/extrato_20261219_030000.dump"
COD=0; SAIDA="$(bash "$RESTAURAR" 2>&1)" || COD=$?
echo "     saída: $SAIDA"
verificar "CA-11 truncado: sai com 1" test "$COD" = 1
verificar "CA-11 truncado: não grava marcador" test ! -e "$BACKUPS/ultimo_restore_ok"
head -c 4096 /dev/urandom > "$BACKUPS/extrato_20261220_030000.dump"
COD=0; bash "$RESTAURAR" > /dev/null 2>&1 || COD=$?
verificar "CA-11 aleatório: sai com 1" test "$COD" = 1
verificar "CA-11 aleatório: não grava marcador" test ! -e "$BACKUPS/ultimo_restore_ok"
verificar "CA-11 não deixa diretório temporário" bash -c '! ls -d /tmp/restauracao.* > /dev/null 2>&1'
verificar "CA-11 não deixa servidor temporário" bash -c '! pgrep -f "/tmp/restauracao\." > /dev/null'

# sem nenhum dump
VAZIO=$(mktemp -d); COD=0; BACKUP_DIR="$VAZIO" bash "$RESTAURAR" > /dev/null 2>&1 || COD=$?
verificar "sem dump: sai com 1" test "$COD" = 1

# dump com versão que o código não conhece (migrações do código menos que as do dump)
POUCAS=$(mktemp -d); cp /repo/db/migrations/001_schema.sql "$POUCAS"/
COD=0; MIGRACOES_DIR="$POUCAS" bash "$RESTAURAR" "$BOM" > /dev/null 2>&1 || COD=$?
verificar "dump mais novo que o código: sai com 1" test "$COD" = 1

gosu postgres pg_ctl -D "$ORIGEM/dados" -m immediate stop > /dev/null 2>&1
echo
if [ "$FALHAS" -ne 0 ]; then echo "$FALHAS verificação(ões) falharam"; exit 1; fi
echo "todas as verificações passaram"
