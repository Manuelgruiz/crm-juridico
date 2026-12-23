#!/usr/bin/env bash
# Applies the migrations to a throwaway local Postgres and runs the RLS checks.
# Requires local Postgres binaries (initdb, pg_ctl, psql).
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d)
trap 'pg_ctl -D "$tmp/data" stop -m fast >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
initdb -D "$tmp/data" -U postgres -A trust >/dev/null
pg_ctl -D "$tmp/data" -o "-p 54999 -k $tmp -c listen_addresses=''" -l "$tmp/log" -w start >/dev/null
run() { psql -h "$tmp" -p 54999 -U postgres -q -v ON_ERROR_STOP=1 -f "$1"; }
run supabase/tests/stub_supabase.sql
for migration in supabase/migrations/*.sql; do run "$migration"; done
run supabase/tests/rls_test.sql
