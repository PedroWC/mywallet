#!/bin/bash
# Instalado em /usr/local/bin/extrato-deploy pelo root e chamado pela chave de deploy
# (`command=` no authorized_keys), que não consegue rodar outra coisa. Recebe o código
# da main como um tar no stdin e o SHA do commit em $SSH_ORIGINAL_COMMAND, troca os
# arquivos de /opt/extrato (menos o .env e os marcadores de versão) e sobe.
#
# Cada deploy tem uma etiqueta de imagem (o SHA). Se a versão nova não ficar saudável, o script
# sobe de novo a etiqueta anterior (M-05). A migração do banco NÃO volta junto: o código antigo
# precisa funcionar com o schema novo (regra "expandir, depois contrair", docs/operacao.md).
set -euo pipefail

DESTINO="${EXTRATO_DESTINO:-/opt/extrato}"
URL_SAUDE="${EXTRATO_URL_SAUDE:-http://127.0.0.1:8080/health}"

# O SHA vem de quem tem a chave de deploy: é texto livre, então só passa o formato exato.
entrada="${SSH_ORIGINAL_COMMAND-}"
if [ -z "$entrada" ]; then
  tag="manual-$(date +%Y%m%d%H%M%S)"
  echo "AVISO: deploy sem SHA; usando a etiqueta $tag" >&2
elif [[ "$entrada" =~ ^[0-9a-f]{40}$ ]]; then
  tag="$entrada"
else
  echo "ERRO: SHA inválido (esperado 40 caracteres hexadecimais minúsculos)" >&2
  exit 2
fi

recebido=$(mktemp -d)
trap 'rm -rf "$recebido"' EXIT

tar -x -C "$recebido"
[ -f "$recebido/docker-compose.yml" ] || { echo "pacote sem docker-compose.yml" >&2; exit 1; }

# Etiqueta que está no ar agora; valor fora do formato de etiqueta do Docker é ignorado.
anterior=""
if [ -f "$DESTINO/.versao-atual" ]; then
  anterior=$(head -n 1 "$DESTINO/.versao-atual")
  [[ "$anterior" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]] || anterior=""
fi

# --delete tira o que saiu do repositório (ex.: migrações antigas); o .env e os marcadores ficam.
rsync -a --delete --exclude=/.env --exclude=/.versao-atual --exclude=/.versao-anterior \
  "$recebido"/ "$DESTINO"/
cd "$DESTINO"
export EXTRATO_TAG="$tag"

# Backup antes de subir, porque as migrações rodam na partida da API. Código 3 = o dump local existe,
# mas a cópia externa não está em dia: só avisa (não impede corrigir um incidente por deploy).
if docker compose ps --status running --services | grep -qx postgres; then
  rc=0
  docker compose run --rm -T backup /backup.sh agora || rc=$?
  if [ "$rc" -eq 3 ]; then
    echo "AVISO: backup local feito, mas a cópia fora do servidor não está em dia" >&2
  elif [ "$rc" -ne 0 ]; then
    echo "ERRO: o backup antes do deploy falhou (código $rc); deploy cancelado" >&2
    exit "$rc"
  fi
fi

# Imagens: a CI constrói e publica api e web no GHCR com a etiqueta do SHA (M-05, D-5); o pacote traz o
# prefixo em `.imagens` (ex.: ghcr.io/dono/). O servidor só faz `pull`; se não houver prefixo, se o pull
# falhar ou com EXTRATO_MODO=build, constrói localmente (caminho de contingência). Os containers antigos
# seguem no ar; a indisponibilidade é só a troca.
registro=""
if [ -f .imagens ]; then
  registro=$(head -n 1 .imagens)
  [[ "$registro" =~ ^[a-z0-9][a-z0-9._:/-]*/$ ]] || registro=""
fi
if [ -n "$registro" ] && [ "${EXTRATO_MODO-}" != build ]; then
  if EXTRATO_REGISTRO="$registro" docker compose pull api web; then
    export EXTRATO_REGISTRO="$registro"
  else
    echo "AVISO: pull de $registro falhou; construindo as imagens no servidor" >&2
    docker compose build
  fi
else
  docker compose build
fi

# Mantém as 3 últimas etiquetas de cada imagem, sempre com a atual e a anterior (D-6). Nunca falha o deploy.
podar() {
  local atual="$1" voltar="$2" nome ref tag n
  for nome in extrato-api extrato-web; do
    for ref in "${registro}${nome}" "$nome"; do
      n=0
      while read -r tag; do
        [ -n "$tag" ] || continue
        n=$((n + 1))
        if [ "$tag" = "$atual" ] || [ "$tag" = "$voltar" ] || [ "$n" -le 3 ]; then continue; fi
        docker image rm "$ref:$tag" > /dev/null 2>&1 || true
      done < <(docker image ls --format '{{.Tag}}' "$ref" 2> /dev/null || true)
      [ -n "$registro" ] || break
    done
  done
}

# `backup` fica de fora: ele não decide se a versão está boa.
subir() {
  docker compose up -d --wait --remove-orphans postgres api web && curl -fsS "$URL_SAUDE"
}

if subir; then
  echo
  gravar() { printf '%s\n' "$2" > "$1.tmp" && mv "$1.tmp" "$1"; }
  if [ -n "$anterior" ] && [ "$anterior" != "$tag" ]; then gravar .versao-anterior "$anterior"; fi
  gravar .versao-atual "$tag"
  docker compose up -d backup
  podar "$tag" "$(cat .versao-anterior 2> /dev/null || true)" || true
  docker compose ps --format '{{.Service}} {{.Status}}'
  # Backup fora do servidor ou restauração sem teste recente: só avisa (D-7).
  if ! motivo=$(docker compose exec -T backup sh /saude.sh 2>&1); then
    echo "AVISO: backup com pendência (${motivo//$'\n'/; })" >&2
  fi
  echo "Versão no ar: $tag"
  exit 0
fi

echo "ERRO: a versão $tag não ficou saudável" >&2
if [ -z "$anterior" ] || [ "$anterior" = "$tag" ]; then
  echo "ERRO: sem versão anterior registrada; não há volta automática. Intervenção manual." >&2
  exit 1
fi
echo "VOLTA AUTOMÁTICA para $anterior" >&2
# A anterior pode ter sido construída no servidor (sem prefixo) ou baixada (com prefixo): usa a que existir.
if [ -n "${EXTRATO_REGISTRO-}" ] && ! docker image inspect "${EXTRATO_REGISTRO}extrato-api:$anterior" > /dev/null 2>&1; then
  export EXTRATO_REGISTRO=""
fi
if EXTRATO_TAG="$anterior" docker compose up -d --wait api web \
  && EXTRATO_TAG="$anterior" curl -fsS "$URL_SAUDE" > /dev/null; then
  echo "Voltou para $anterior; o deploy de $tag FALHOU." >&2
else
  echo "ERRO: a volta para $anterior também falhou. Intervenção manual." >&2
fi
exit 1
