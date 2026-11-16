#!/usr/bin/env bash
# LOCAL TESTING ONLY: fresh database + local API + website + notify function.
# Needs a PostgreSQL 15+ server (PGHOST/PGPORT/PGUSER) and Deno.
set -euo pipefail
cd "$(dirname "$0")/.."
export PGHOST=${PGHOST:-/tmp} PGPORT=${PGPORT:-54329} PGUSER=${PGUSER:-postgres} PGDATABASE=${PGDATABASE:-nn_local}
DENO=${DENO:-deno}
psql -d postgres -qc "drop database if exists $PGDATABASE with (force)" -c "create database $PGDATABASE"
for f in tests/sql/00_supabase_stubs.sql supabase/migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null; done
psql -q -v ON_ERROR_STOP=1 <<SQL
insert into auth.users(id, email, encrypted_password) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '${ADMIN_EMAIL:-owner@local.test}', crypt('${ADMIN_PASSWORD:-local-pass-123}', gen_salt('bf')));
insert into public.admins(user_id) values ('aaaaaaaa-0000-0000-0000-000000000001');
SQL
# SEED=0 starts with an empty fleet (used by the end-to-end test, which adds its own vehicles)
if [ "${SEED:-1}" = "0" ]; then psql -qc "delete from public.vehicles"; fi
rm -rf tests/.data && mkdir -p tests/.data
FN_PORT=${FN_PORT:-8000}
FN_URL=http://127.0.0.1:$FN_PORT node tests/local-supabase/server.mjs > tests/.data/server.log 2>&1 &
echo $! > tests/.data/server.pid
sleep 1
SERVICE_KEY=$(grep SERVICE_KEY= tests/.data/server.log | cut -d= -f2)
SUPABASE_URL=http://localhost:${API_PORT:-54321} SUPABASE_SERVICE_ROLE_KEY=$SERVICE_KEY \
  "$DENO" run --allow-net --allow-env supabase/functions/notify/index.ts > tests/.data/notify.log 2>&1 &
echo $! > tests/.data/notify.pid
sleep 2
echo "Website: http://localhost:${WEB_PORT:-8080}   Admin: http://localhost:${WEB_PORT:-8080}/admin.html (${ADMIN_EMAIL:-owner@local.test} / ${ADMIN_PASSWORD:-local-pass-123})"
