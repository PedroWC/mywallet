#!/bin/bash
# Testa extrato-deploy.sh com `docker` e `curl` falsos (M-05, CA-01..CA-04).
# Variáveis de controle dos dublês: FAKE_UP_FALHA_TAG e FAKE_SAUDE_FALHA_TAG (falha só nessa etiqueta),
# FAKE_RODANDO=1 (postgres "no ar", dispara o backup).
set -uo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="${SCRIPT_ALVO:-$AQUI/extrato-deploy.sh}"
RAIZ="$(mktemp -d)"
trap 'rm -rf "$RAIZ"' EXIT
FALHAS=0

A=$(printf 'a%.0s' $(seq 40))
B=$(printf 'b%.0s' $(seq 40))

mkdir -p "$RAIZ/bin"
cat > "$RAIZ/bin/docker" <<'DOC'
#!/bin/bash
echo "docker $* [EXTRATO_TAG=${EXTRATO_TAG-}]" >> "$FAKE_LOG"
case "$*" in
  *"ps --status running"*) [ "${FAKE_RODANDO-}" = 1 ] && echo postgres; exit 0 ;;
  *"backup /backup.sh agora"*) exit "${FAKE_BACKUP_RC-0}" ;;
  *"exec -T backup sh /saude.sh"*) [ "${FAKE_BACKUP_SAUDE-}" = ruim ] && { echo "backup externo: nenhuma cópia fora do servidor registrada"; exit 1; }; exit 0 ;;
  *"compose pull"*) [ "${FAKE_PULL_FALHA-}" = 1 ] && exit 1; exit 0 ;;
  *"image ls"*) printf '%s\n' ${FAKE_IMAGENS-}; exit 0 ;;
  *"image inspect"*) exit "${FAKE_INSPECT_RC-0}" ;;
  *"up -d --wait"*) [ -n "${FAKE_UP_FALHA_TAG-}" ] && [ "${EXTRATO_TAG-}" = "$FAKE_UP_FALHA_TAG" ] && exit 1; exit 0 ;;
esac
exit 0
DOC
cat > "$RAIZ/bin/curl" <<'DOC'
#!/bin/bash
echo "curl $* [EXTRATO_TAG=${EXTRATO_TAG-}]" >> "$FAKE_LOG"
[ -n "${FAKE_SAUDE_FALHA_TAG-}" ] && [ "${EXTRATO_TAG-}" = "$FAKE_SAUDE_FALHA_TAG" ] && exit 22
exit 0
DOC
chmod +x "$RAIZ/bin/docker" "$RAIZ/bin/curl"

# Prepara um caso: $D é o /opt/extrato de mentira (com .env e a versão atual $1, se houver).
novo_caso() {
  D="$(mktemp -d "$RAIZ/destino.XXXXXX")"
  PACOTE="$(mktemp -d "$RAIZ/pacote.XXXXXX")"
  export FAKE_LOG="$D.log"
  : > "$FAKE_LOG"
  echo "SEGREDO=1" > "$D/.env"
  echo "antigo" > "$D/velho.txt"
  [ -n "${1-}" ] && echo "$1" > "$D/.versao-atual"
  echo "services: {}" > "$PACOTE/docker-compose.yml"
  echo "novo" > "$PACOTE/novo.txt"
  unset FAKE_PULL_FALHA FAKE_IMAGENS FAKE_INSPECT_RC FAKE_UP_FALHA_TAG FAKE_SAUDE_FALHA_TAG FAKE_RODANDO FAKE_BACKUP_RC FAKE_BACKUP_SAUDE SSH_ORIGINAL_COMMAND
  SAIDA="$D.saida"
}

# Roda o deploy: $1 = valor de SSH_ORIGINAL_COMMAND (omitido = variável ausente).
rodar() {
  local codigo=0
  if [ "$#" -ge 1 ]; then export SSH_ORIGINAL_COMMAND="$1"; fi
  tar -c -C "$PACOTE" . 2>/dev/null | PATH="$RAIZ/bin:$PATH" EXTRATO_DESTINO="$D" bash "$SCRIPT" > "$SAIDA" 2>&1 || codigo=$?
  return "$codigo"
}

instantaneo() { (cd "$D" && find . -type f | sort | xargs cksum); }
chamadas() { cat "$FAKE_LOG"; }

verificar() { # descrição, condição (comando)
  local desc="$1"; shift
  if "$@"; then echo "ok   $desc"; else echo "FALHA $desc"; FALHAS=$((FALHAS + 1)); fi
}
igual() { [ "$1" = "$2" ]; }
contem() { grep -qF -- "$2" <<< "$1"; }
nao_contem() { ! grep -qF -- "$2" <<< "$1"; }

# --- CA-01
novo_caso "$A"; rodar "$B"; codigo=$?
verificar "CA-01 sai com 0" igual "$codigo" 0
verificar "CA-01 .versao-atual = SHA novo" igual "$(cat "$D/.versao-atual")" "$B"
verificar "CA-01 .versao-anterior = SHA que estava no ar" igual "$(cat "$D/.versao-anterior")" "$A"
verificar "CA-01 .env preservado e arquivo removido do pacote sumiu" \
  bash -c "[ \"\$(cat '$D/.env')\" = SEGREDO=1 ] && [ ! -e '$D/velho.txt' ] && [ -e '$D/novo.txt' ]"
verificar "CA-01 build com a etiqueta nova antes do up" \
  bash -c "grep -n 'build' '$FAKE_LOG' | head -1 | grep -q 'EXTRATO_TAG=$B' && [ \$(grep -n 'build' '$FAKE_LOG' | head -1 | cut -d: -f1) -lt \$(grep -n 'up -d --wait' '$FAKE_LOG' | head -1 | cut -d: -f1) ]"

# CA-01 (mesmo SHA de novo: .versao-anterior não é sobrescrito com o próprio SHA)
rodar "$B"; codigo=$?
verificar "CA-01 redeploy do mesmo SHA mantém .versao-anterior" igual "$(cat "$D/.versao-anterior")" "$A"

# --- CA-02: a API nova não sobe; volta para a anterior
novo_caso "$A"; export FAKE_UP_FALHA_TAG="$B"; rodar "$B"; codigo=$?
verificar "CA-02 sai com código diferente de 0" bash -c "[ $codigo -ne 0 ]"
verificar "CA-02 sobe a etiqueta anterior" contem "$(chamadas)" "up -d --wait api web [EXTRATO_TAG=$A]"
verificar "CA-02 .versao-atual não muda" igual "$(cat "$D/.versao-atual")" "$A"
verificar "CA-02 avisa a volta" contem "$(cat "$SAIDA")" "VOLTA AUTOMÁTICA para $A"

# --- CA-02: sobe, mas o /health falha
novo_caso "$A"; export FAKE_SAUDE_FALHA_TAG="$B"; rodar "$B"; codigo=$?
verificar "CA-02 (health) sai com código diferente de 0" bash -c "[ $codigo -ne 0 ]"
verificar "CA-02 (health) volta e confere a saúde da anterior" contem "$(chamadas)" "curl -fsS http://127.0.0.1:8080/health [EXTRATO_TAG=$A]"
verificar "CA-02 (health) .versao-atual não muda" igual "$(cat "$D/.versao-atual")" "$A"

# --- CA-02: a volta também falha
novo_caso "$A"; export FAKE_UP_FALHA_TAG="$B"; export FAKE_SAUDE_FALHA_TAG="$A"; rodar "$B"; codigo=$?
verificar "CA-02 (volta falha) continua saindo com código diferente de 0" bash -c "[ $codigo -ne 0 ]"
verificar "CA-02 (volta falha) pede intervenção manual" contem "$(cat "$SAIDA")" "também falhou"

# --- CA-03: primeiro deploy
novo_caso ""; export FAKE_UP_FALHA_TAG="$B"; rodar "$B"; codigo=$?
verificar "CA-03 sai com código diferente de 0" bash -c "[ $codigo -ne 0 ]"
verificar "CA-03 diz que não há versão anterior" contem "$(cat "$SAIDA")" "sem versão anterior"
verificar "CA-03 não tenta segundo up" igual "$(grep -c 'up -d --wait' "$FAKE_LOG")" 1
verificar "CA-03 não grava .versao-atual" bash -c "[ ! -e '$D/.versao-atual' ]"

# --- CA-04: entrada inválida não toca em nada
for ruim in "; touch $RAIZ/invadido" "${B:0:39}" "$(printf 'A%.0s' $(seq 40))" "  " "$B extra" '$(touch invadido)'; do
  novo_caso "$A"; antes="$(instantaneo)"; rodar "$ruim"; codigo=$?
  verificar "CA-04 recusa [$ruim]" bash -c "[ $codigo -ne 0 ]"
  verificar "CA-04 nada alterado [$ruim]" igual "$(instantaneo)" "$antes"
  verificar "CA-04 nenhum comando docker [$ruim]" bash -c "[ ! -s '$FAKE_LOG' ]"
  verificar "CA-04 nada executado [$ruim]" bash -c "[ ! -e '$RAIZ/invadido' ] && [ ! -e invadido ]"
done

# --- CA-04: SHA ausente usa etiqueta manual e avisa
novo_caso "$A"; rodar; codigo=$?
verificar "CA-04 sem SHA: sai com 0" igual "$codigo" 0
verificar "CA-04 sem SHA: etiqueta manual-" bash -c "grep -q '^manual-' '$D/.versao-atual'"
verificar "CA-04 sem SHA: avisa" contem "$(cat "$SAIDA")" "AVISO: deploy sem SHA"

# --- backup só quando o banco está no ar
novo_caso "$A"; export FAKE_RODANDO=1; rodar "$B"
verificar "backup antes do build quando o postgres está no ar" contem "$(chamadas)" "run --rm -T backup /backup.sh agora"

# --- CA-13: backup externo atrasado só avisa
novo_caso "$A"; export FAKE_BACKUP_SAUDE=ruim; rodar "$B"; codigo=$?
verificar "CA-13 deploy não falha" igual "$codigo" 0
verificar "CA-13 avisa com o motivo" contem "$(cat "$SAIDA")" "AVISO: backup com pendência (backup externo: nenhuma cópia"
verificar "CA-13 .versao-atual avança mesmo assim" igual "$(cat "$D/.versao-atual")" "$B"

# --- backup: cópia externa pendente (código 3) só avisa; dump falho (código 1) cancela
novo_caso "$A"; export FAKE_RODANDO=1 FAKE_BACKUP_RC=3; rodar "$B"; codigo=$?
verificar "backup rc=3: deploy segue" igual "$codigo" 0
verificar "backup rc=3: avisa" contem "$(cat "$SAIDA")" "AVISO: backup local feito"
novo_caso "$A"; export FAKE_RODANDO=1 FAKE_BACKUP_RC=1; rodar "$B"; codigo=$?
verificar "backup rc=1: deploy cancelado" igual "$codigo" 1
verificar "backup rc=1: sem build" bash -c "! grep -q ' build' '$FAKE_LOG'"
verificar "backup rc=1: .versao-atual intacto" igual "$(cat "$D/.versao-atual")" "$A"


# --- CA-06: com .imagens o servidor faz pull e nunca build
novo_caso "$A"; echo "ghcr.io/dono/" > "$PACOTE/.imagens"; rodar "$B"; codigo=$?
verificar "CA-06 sai com 0" igual "$codigo" 0
verificar "CA-06 faz pull de api e web" contem "$(chamadas)" "compose pull api web"
verificar "CA-06 não faz build" nao_contem "$(chamadas)" "compose build"

# --- CA-06: pull falha, cai para o build local e avisa
novo_caso "$A"; echo "ghcr.io/dono/" > "$PACOTE/.imagens"; export FAKE_PULL_FALHA=1; rodar "$B"; codigo=$?
verificar "CA-06 (pull falha) ainda sobe" igual "$codigo" 0
verificar "CA-06 (pull falha) constrói no servidor" contem "$(chamadas)" "compose build"
verificar "CA-06 (pull falha) avisa" contem "$(cat "$SAIDA")" "AVISO: pull de ghcr.io/dono/ falhou"

# --- CA-06: sem .imagens (ou prefixo inválido) constrói localmente
novo_caso "$A"; rodar "$B"; codigo=$?
verificar "CA-06 (sem .imagens) constrói" contem "$(chamadas)" "compose build"
novo_caso "$A"; echo 'ghcr.io/x; rm -rf /' > "$PACOTE/.imagens"; rodar "$B"; codigo=$?
verificar "CA-06 (prefixo inválido) ignora e constrói" contem "$(chamadas)" "compose build"
verificar "CA-06 (prefixo inválido) não faz pull" nao_contem "$(chamadas)" "compose pull"

# --- CA-07: só as 3 últimas etiquetas ficam, com a atual (B) e a anterior (A)
novo_caso "$A"; echo "ghcr.io/dono/" > "$PACOTE/.imagens"; export FAKE_IMAGENS="$B ccc ddd eee $A"; rodar "$B"; codigo=$?
verificar "CA-07 remove a 4ª etiqueta" contem "$(chamadas)" "image rm ghcr.io/dono/extrato-api:eee"
verificar "CA-07 remove a 4ª etiqueta também do web" contem "$(chamadas)" "image rm ghcr.io/dono/extrato-web:eee"
verificar "CA-07 mantém as 3 mais novas" nao_contem "$(chamadas)" "image rm ghcr.io/dono/extrato-api:ddd"
verificar "CA-07 nunca remove a atual" nao_contem "$(chamadas)" "image rm ghcr.io/dono/extrato-api:$B"
verificar "CA-07 nunca remove a anterior" nao_contem "$(chamadas)" "image rm ghcr.io/dono/extrato-api:$A"

if [ "$FALHAS" -ne 0 ]; then echo "$FALHAS verificação(ões) falharam"; exit 1; fi
echo "todas as verificações passaram"
