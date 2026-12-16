#!/usr/bin/env bash
# Prueba de punta a punta con una pila de Supabase REAL en local (Docker +
# Supabase CLI), configurada como un proyecto nuevo de producción:
#   - claves nuevas sb_publishable_ / sb_secret_
#   - sin permisos automáticos en tablas nuevas (auto_expose_new_tables = false)
#   - base de datos instalada con supabase/instalar-supabase.sql (el mismo archivo
#     que se pega en el SQL Editor), no con las migraciones sueltas
# Después compila y arranca la app (next build + next start) y ejecuta
# tests/e2e/*.test.mjs: carta, pedidos, caja, personal, realtime, permisos, informes.
#
# Uso: scripts/test-e2e.sh            (necesita docker, node 20+ y web/node_modules)
#      SUPABASE=/ruta/supabase scripts/test-e2e.sh  para otro binario de la CLI
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SUPABASE="${SUPABASE:-npx --yes supabase@latest}"
WORK="${E2E_WORKDIR:-$ROOT/.e2e}"
PORT="${E2E_APP_PORT:-3100}"
ADMIN_KEY="clave-soporte-e2e"

mkdir -p "$WORK"
cd "$WORK"
if [ ! -f supabase/config.jsonc ] && [ ! -f supabase/config.toml ]; then
  $SUPABASE init --yes >/dev/null
  # Igual que un proyecto nuevo de Supabase: nada se expone sin GRANT explícito.
  # Sin estudio, correo ni analíticas (no hacen falta y tardan).
  node - <<'JS'
const fs = require("fs");
const f = fs.existsSync("supabase/config.jsonc") ? "supabase/config.jsonc" : null;
if (!f) throw new Error("Esta prueba espera supabase/config.jsonc (Supabase CLI 3+)");
let s = fs.readFileSync(f, "utf8");
s = s.replace(/\/\/ "auto_expose_new_tables": true,/, '"auto_expose_new_tables": false,');
s = s.replace(/"sql_paths": \["\.\/seed\.sql"\]/, '"sql_paths": []');
for (const sec of ["studio", "local_smtp", "analytics"]) {
  s = s.replace(new RegExp(`(\\n  "${sec}": \\{\\n\\s+"enabled": )true`), "$1false");
}
fs.writeFileSync(f, s);
JS
fi
rm -rf supabase/migrations && mkdir -p supabase/migrations

$SUPABASE status >/dev/null 2>&1 || $SUPABASE start
$SUPABASE db reset
eval "$($SUPABASE status -o env 2>/dev/null | grep -E '^(API_URL|DB_URL|PUBLISHABLE_KEY|SECRET_KEY)=')"

echo "→ instalar-supabase.sql"
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/instalar-supabase.sql"
[ "$(psql "$DB_URL" -Atc "select count(*) from cron.job where jobname = 'expire-card-orders'")" = 1 ] \
  || { echo "FALTA la tarea pg_cron expire-card-orders"; exit 1; }
TABLE_TOKEN="$(psql "$DB_URL" -Atc "select token from public.tables where number = 3")"

echo "→ next build"
cd "$ROOT/web"
export NEXT_PUBLIC_SUPABASE_URL="$API_URL" NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY"
export SUPABASE_SERVICE_ROLE_KEY="$SECRET_KEY" ADMIN_INITIAL_KEY="$ADMIN_KEY"
npx next build >"$WORK/build.log" 2>&1 || { tail -40 "$WORK/build.log"; exit 1; }
npx next start -p "$PORT" >"$WORK/next.log" 2>&1 &
NEXT_PID=$!
trap 'kill $NEXT_PID 2>/dev/null || true' EXIT
for _ in $(seq 60); do curl -fs -o /dev/null "http://localhost:$PORT/login" && break; sleep 1; done

cd "$ROOT"
SUPABASE_URL="$API_URL" SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY" SUPABASE_SECRET_KEY="$SECRET_KEY" \
ADMIN_INITIAL_KEY="$ADMIN_KEY" TABLE_TOKEN="$TABLE_TOKEN" APP_URL="http://localhost:$PORT" DB_URL="$DB_URL" \
  node --test --test-concurrency=1 tests/e2e/*.test.mjs
