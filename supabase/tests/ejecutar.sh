#!/usr/bin/env bash
# Crea una base PostgreSQL local limpia, aplica las migraciones y ejecuta las pruebas.
# Uso: PGUSER=postgres ./supabase/tests/ejecutar.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${DB:-control_facturas_pruebas}
dropdb --if-exists "$DB" >/dev/null
createdb "$DB"
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f tests/00_supabase_shim.sql
for f in migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f"; done
for f in tests/{0[1-9],[1-9][0-9]}*.sql; do psql -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -f "$f" 2>&1 | grep -v "^$" | sed -E 's/^psql:[^ ]+ (NOTICE|ERROR): +/\1: /'; done
