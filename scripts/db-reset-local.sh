#!/usr/bin/env bash
# Ricrea il database di test locale applicando lo shim Supabase e le migrazioni.
# Uso: DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres scripts/db-reset-local.sh
set -euo pipefail
ADMIN_URL="${DATABASE_URL:-postgres://postgres:postgres@localhost:5432/postgres}"
DB_NAME="${TEST_DB_NAME:-agenda_test}"
TEST_URL="${ADMIN_URL%/*}/${DB_NAME}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

psql "$ADMIN_URL" -q -v ON_ERROR_STOP=1 -c "drop database if exists ${DB_NAME} with (force)" -c "create database ${DB_NAME}"
psql "$TEST_URL" -q -v ON_ERROR_STOP=1 -f "$ROOT/tests/db/supabase-shim.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  psql "$TEST_URL" -q -v ON_ERROR_STOP=1 -f "$f"
done
echo "Database ${DB_NAME} pronto"
