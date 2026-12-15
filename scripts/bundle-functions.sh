#!/usr/bin/env bash
# Genera una versión de UN SOLO ARCHIVO de cada Edge Function de pago, para
# pegarla en el editor web de Supabase (Edge Functions → Deploy a new function
# → Via Editor) sin necesidad de la CLI. Las dependencias npm: quedan como import.
# Requiere Deno 2.4+. Salida: supabase/dashboard-bundles/<funcion>.ts
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DENO="${DENO:-deno}"
OUT="$ROOT/supabase/dashboard-bundles"
mkdir -p "$OUT"
for fn in create-payment-intent stripe-webhook; do
  tmp="$(mktemp)"
  "$DENO" bundle --external 'npm:*' --format esm -o "$tmp" "$ROOT/supabase/functions/$fn/index.ts" >/dev/null 2>&1
  {
    echo "// @ts-nocheck"
    echo "// GENERADO por scripts/bundle-functions.sh a partir de supabase/functions/$fn/ — no editar a mano."
    echo "// Pegar entero en el editor de Supabase como función \"$fn\" (Verify JWT desactivado)."
    cat "$tmp"
  } > "$OUT/$fn.ts"
  rm -f "$tmp"
  echo "→ $OUT/$fn.ts"
done
