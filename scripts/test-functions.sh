#!/usr/bin/env bash
# Pruebas de las Edge Functions de pago (supabase/functions/tests) contra un
# Postgres temporal con las migraciones aplicadas. Stripe se simula (no hace
# falta cuenta ni red, salvo para descargar dependencias la primera vez).
# Requiere Postgres 15+ (initdb, pg_ctl, psql) y Deno 2. No ejecutar como root.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(dirname "$(command -v initdb || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
DENO="${DENO:-deno}"
TMP="$(mktemp -d)"
PORT="${PGPORT_TEST:-54330}"
trap '"$PGBIN/pg_ctl" -D "$TMP/data" stop -m fast >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT

"$PGBIN/initdb" -D "$TMP/data" -U postgres -A trust >/dev/null
"$PGBIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/log" -w start >/dev/null

PSQL=(psql -h "$TMP" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -f "$ROOT/supabase/tests/supabase_stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do "${PSQL[@]}" -f "$f"; done
"${PSQL[@]}" -f "$ROOT/supabase/seed.sql"

PGHOST="$TMP" PGPORT="$PORT" "$DENO" test --allow-env --allow-net --allow-read --allow-write="$TMP" --allow-sys \
  "$ROOT/supabase/functions/tests/"
