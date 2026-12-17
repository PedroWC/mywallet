#!/usr/bin/env bash
# Gera o .env a partir dos Codespaces secrets e sobe a stack (docs/operacao.md).
# Roda a cada partida do Codespace; o .env nunca é versionado.
set -euo pipefail
cd "$(dirname "$0")/.."

faltando=()
for v in POSTGRES_PASSWORD APP_USER_PASSWORD JWT_SECRET; do
  [ -n "${!v:-}" ] || faltando+=("$v")
done
if [ "${#faltando[@]}" -gt 0 ]; then
  echo "Faltam Codespaces secrets: ${faltando[*]}" >&2
  echo "Cadastre em https://github.com/settings/codespaces e reinicie o Codespace." >&2
  exit 1
fi

# Aspas simples: o Compose não interpreta '$' dentro delas.
linha() { printf "%s='%s'\n" "$1" "${2//\'/}"; }

{
  linha POSTGRES_PASSWORD "$POSTGRES_PASSWORD"
  linha APP_USER "extrato"
  linha APP_USER_PASSWORD "$APP_USER_PASSWORD"
  linha JWT_SECRET "$JWT_SECRET"
  linha TZ "America/Campo_Grande"
  linha APP_URL "https://${CODESPACE_NAME}-8080.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
  # O tráfego chega ao nginx pelo gateway da bridge do Docker (docs/operacao.md).
  linha NGINX_PROXY_CONFIAVEL "172.16.0.0/12"
  for v in ANTHROPIC_API_KEY SMTP_HOST SMTP_USER SMTP_PASS SMTP_FROM; do
    [ -z "${!v:-}" ] || linha "$v" "${!v}"
  done
} > .env
chmod 600 .env

docker compose up -d --build
