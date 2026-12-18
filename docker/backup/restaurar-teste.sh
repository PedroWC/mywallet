#!/bin/bash
# Prova que o dump mais recente restaura (M-05, RNF-23). Sobe um PostgreSQL TEMPORÁRIO só por socket,
# num diretório descartável e numa porta própria, restaura o dump, confere a sanidade e apaga tudo.
# Nunca toca no banco real: ignora PGHOST/PGPORT/PGUSER do ambiente.
# Uso: restaurar-teste.sh [arquivo.dump]   (padrão: o extrato_*.dump mais recente de $BACKUP_DIR)
# Saída: 0 e grava $BACKUP_DIR/ultimo_restore_ok só se tudo passou; senão sai com 1 sem tocar no marcador.
# Os logs trazem só contagens e nomes de tabela, nunca dado financeiro (RNF-09, RNF-11).
set -uo pipefail
umask 077

DIR_DUMPS="${BACKUP_DIR:-/backups}"
MIGRACOES="${MIGRACOES_DIR:-/migracoes}"
PORTA=54329
BANCO=extrato_restaurado
unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE PGSERVICE PGOPTIONS

DUMP="${1:-}"
if [ -z "$DUMP" ]; then
  DUMP="$(ls -1 "$DIR_DUMPS"/extrato_*.dump 2>/dev/null | sort | tail -n 1)"
fi
[ -n "$DUMP" ] && [ -f "$DUMP" ] || { echo "[restauração] ERRO: nenhum dump em $DIR_DUMPS" >&2; exit 1; }

TMP="$(mktemp -d /tmp/restauracao.XXXXXX)"
SERVIDOR=0
# O initdb e o servidor não rodam como root: usam o usuário postgres (gosu). Os clientes rodam como
# root, porque só ele lê o dump (umask 077), e entram pelo socket com autenticação trust.
rodar_pg() { if [ "$(id -u)" = 0 ]; then gosu postgres "$@"; else "$@"; fi; }
limpar() {
  if [ "$SERVIDOR" = 1 ]; then rodar_pg pg_ctl -D "$TMP/dados" -m immediate -w stop > /dev/null 2>&1; fi
  rm -rf "$TMP"
}
trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
chown postgres "$TMP" 2> /dev/null || true

falhar() { echo "[restauração] ERRO: $1" >&2; exit 1; }

echo "[restauração] restaurando $(basename "$DUMP")"
rodar_pg initdb -D "$TMP/dados" --username=postgres --auth=trust \
  --locale-provider=icu --icu-locale=pt-BR --locale=C.UTF-8 > /dev/null 2>&1 || falhar "initdb falhou"
rodar_pg pg_ctl -D "$TMP/dados" -w -l "$TMP/servidor.log" \
  -o "-c listen_addresses='' -c unix_socket_directories=$TMP -c port=$PORTA -c fsync=off" start > /dev/null 2>&1 \
  || falhar "o PostgreSQL temporário não subiu"
SERVIDOR=1

export PGHOST="$TMP" PGPORT="$PORTA" PGUSER=postgres
# Mesmos parâmetros de criação do banco de produção (docker-compose.yml).
createdb --template=template0 --locale-provider=icu --icu-locale=pt-BR --locale=C.UTF-8 "$BANCO" \
  || falhar "createdb falhou"
pg_restore --dbname="$BANCO" --exit-on-error --no-owner --no-privileges "$DUMP" > /dev/null 2> "$TMP/restore.log" \
  || falhar "pg_restore recusou o dump ($(head -c 200 "$TMP/restore.log" | tr '\n' ' '))"

consulta() { psql --no-psqlrc --tuples-only --no-align --quiet --dbname="$BANCO" --command "$1" 2> /dev/null; }

# --- sanidade: só números e nomes de tabela
maxv="$(consulta 'SELECT max(versao) FROM schema_version')"
nv="$(consulta 'SELECT count(*) FROM schema_version')"
[ -n "$maxv" ] && [ "$maxv" -ge 1 ] 2> /dev/null || falhar "schema_version vazia"
[ "$nv" = "$maxv" ] || falhar "schema_version incompleta ($nv linhas, versão máxima $maxv)"
arquivos="$(ls -1 "$MIGRACOES" 2> /dev/null | grep -cE '^[0-9]{3}_.+\.sql$' || true)"
# O dump pode ser anterior às migrações mais novas; nunca pode ter versão que o código não conhece.
if [ "${arquivos:-0}" -gt 0 ] && [ "$maxv" -gt "$arquivos" ]; then
  falhar "o dump tem versão $maxv, mas o código só conhece $arquivos migrações"
fi
for t in usuario lancamento fatura refresh_token; do
  [ "$(consulta "SELECT to_regclass('public.$t') IS NOT NULL")" = t ] || falhar "tabela $t ausente"
done
n_lanc="$(consulta 'SELECT count(*) FROM lancamento')"
[ -n "$n_lanc" ] || falhar "não foi possível ler lancamento"
n_usu="$(consulta 'SELECT count(*) FROM usuario')"
[ -n "$n_usu" ] || falhar "não foi possível ler usuario"

echo "[restauração] OK: schema_version $maxv, $n_usu usuários e $n_lanc lançamentos lidos"
printf '%s\n' "$(date +%s)" > "$DIR_DUMPS/ultimo_restore_ok.tmp" && mv "$DIR_DUMPS/ultimo_restore_ok.tmp" "$DIR_DUMPS/ultimo_restore_ok"
exit 0
