#!/usr/bin/env bash
# Genera supabase/instalar-supabase.sql: TODO lo necesario para un proyecto de
# Supabase vacío en un solo archivo (migraciones + carta real + 31 mesas),
# para pegarlo en el SQL Editor sin instalar nada. Cada parte va en su propia
# transacción (begin/commit): el SQL Editor manda todo de una vez y un valor
# nuevo de enum no se puede usar en la misma transacción en que se crea.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/supabase/instalar-supabase.sql"
{
  echo "-- ============================================================================"
  echo "-- INSTALACIÓN COMPLETA DE DON SIMÓN EN SUPABASE (proyecto NUEVO y vacío)"
  echo "-- Supabase → SQL Editor → New query → pegar TODO este archivo → Run."
  echo "-- Ejecutar UNA sola vez. Generado por scripts/build-instalar-supabase.sh;"
  echo "-- no editar a mano (editar las migraciones y volver a generarlo)."
  echo "-- ============================================================================"
  for f in "$ROOT"/supabase/migrations/*.sql; do
    echo; echo "-- ---------------------------------------------------------------------------"
    echo "-- $(basename "$f")"
    echo "-- ---------------------------------------------------------------------------"
    echo "begin;"; cat "$f"; echo; echo "commit;"
  done
  echo; echo "-- ---------------------------------------------------------------------------"
  echo "-- Carta real (seed-carta-don-simon.sql)"
  echo "-- ---------------------------------------------------------------------------"
  echo "begin;"; cat "$ROOT/supabase/seed-carta-don-simon.sql"; echo; echo "commit;"
  echo; echo "-- ---------------------------------------------------------------------------"
  echo "-- Mesas 1 a 31 (cada una con su código secreto para el QR/NFC)"
  echo "-- ---------------------------------------------------------------------------"
  echo "insert into public.tables (number) select n from generate_series(1, 31) n on conflict (number) do nothing;"
} > "$OUT"
echo "Escrito $OUT ($(wc -l < "$OUT") líneas)"
