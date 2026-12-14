#!/usr/bin/env bash
# Runs the migration, the seed and the access checks on a throwaway local Postgres.
# Needs Postgres 15+ binaries (initdb, pg_ctl, psql). Usage: npm run test:rls
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin /opt/homebrew/opt/postgresql@*/bin /usr/local/opt/postgresql@*/bin 2>/dev/null | sort -V | tail -1 || true)}"
PORT="${PGPORT:-54339}"
DATA="$(mktemp -d -t clientdesk-pg-XXXX)"
RUN_AS=""
if [ "$(id -u)" = "0" ]; then chown postgres "$DATA"; RUN_AS="runuser -u postgres --"; fi
trap '$RUN_AS "$PGBIN/pg_ctl" -D "$DATA" stop -m fast >/dev/null 2>&1 || true; rm -rf "$DATA"' EXIT

$RUN_AS "$PGBIN/initdb" -D "$DATA" -U postgres >/dev/null
$RUN_AS "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp" -l "$DATA/log" start >/dev/null
PSQL=(psql -h /tmp -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -f supabase/tests/auth-stub.sql
"${PSQL[@]}" -f supabase/migrations/*.sql
"${PSQL[@]}" -f supabase/seed.sql
"${PSQL[@]}" -f supabase/tests/rls.sql 2>&1 | sed 's/^psql:[^ ]* NOTICE:  //'
