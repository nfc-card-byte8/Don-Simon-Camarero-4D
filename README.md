# Don-Simon-Camarero-4D
camarero 4D

## Estructura

- `web/` — app Next.js (carta del comensal, caja, panel del dueño y de administración). Ver `web/README.md`.
- `supabase/migrations/` — base de datos. `supabase/functions/` — pagos con Stripe (Edge Functions).

## Documentación
- [docs/database.md](docs/database.md): esquema, RPC, roles e informes.
- [docs/api.md](docs/api.md): contrato frontend/backend, pagos con Stripe (Google Pay / Apple Pay), despliegue.

## Pruebas

- `scripts/test-db.sh`: migraciones y RPC en un Postgres temporal.
- `scripts/test-functions.sh`: funciones de pago (Stripe simulado).
- `scripts/test-e2e.sh`: **de punta a punta** con Supabase real en local (Docker + Supabase CLI) configurado como un proyecto nuevo de producción (claves `sb_publishable_`/`sb_secret_`, sin permisos automáticos), instalado con `supabase/instalar-supabase.sql`, y la app compilada. Prueba carta, pedidos (efectivo/tarjeta, sin nombre, segundo pedido), caja, alta y acceso del personal con bloqueo, realtime, permisos de anon/camarero/dueño, informes y fotos de la carta.
- GitHub Actions (`.github/workflows/pruebas.yml`) lanza las tres en cada PR.

## Actualizar el Supabase ya instalado

Cuando una PR añade migraciones, se publica también un `supabase/actualizar-AAAA-MM-DD.sql` para pegar en el SQL Editor del proyecto en producción (se puede ejecutar más de una vez).
