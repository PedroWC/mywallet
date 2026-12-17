#!/bin/bash
# Roda uma vez, na criação do volume. A API e o backup usam um usuário sem privilégios de
# administração, dono apenas do banco do app (menor privilégio).
set -euo pipefail

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv usuario APP_USER
\getenv senha APP_USER_PASSWORD
\getenv banco POSTGRES_DB
CREATE ROLE :"usuario" LOGIN PASSWORD :'senha' NOSUPERUSER NOCREATEDB NOCREATEROLE;
ALTER DATABASE :"banco" OWNER TO :"usuario";
ALTER SCHEMA public OWNER TO :"usuario";
SQL
