# Base de datos (Supabase / Postgres)

Un solo restaurante. Importes siempre en **céntimos** (`integer`), IVA incluido.
Migraciones en `supabase/migrations/`, datos de ejemplo en `supabase/seed.sql`.

## Tablas

| Tabla | Para qué |
|---|---|
| `restaurant_settings` | Fila única: nombre, zona horaria (`Europe/Madrid`), IVA (10 %), hora de corte del día, interruptor `ordering_enabled`, minutos para caducar pedidos con tarjeta. |
| `staff_profiles` | Personal enlazado a `auth.users`, con `role`: `admin` (nosotros), `owner` (dueño), `cashier` (caja). |
| `tables` | Mesas. `token` aleatorio = lo que va en el QR y en la pegatina NFC (`https://<dominio>/m/<token>`). |
| `categories`, `products` | Carta en ES/EN. `active=false` oculta; `available=false` = "agotado" (se ve, no se pide). |
| `allergens`, `product_allergens` | Los 14 alérgenos UE (ya cargados) y su relación con productos. |
| `orders` | Pedido/comanda. `serial` = `dd/mm/yyyy/n`. |
| `order_items` | Líneas con copia de nombre y precio en el momento del pedido. |
| `payments` | Cobros (efectivo o Stripe). Máximo un pago `succeeded` por pedido. |
| `print_jobs` | Cola de impresión de comandas (también reimpresiones). |
| `daily_counters` | Contador interno del número diario. Sin acceso por API. |

## Ciclo de vida del pedido

```
            create_order (comensal)
                    │
                 pending ──────────────► cancelled   (caja, o tarjeta sin pagar tras 30 min)
                    │
   efectivo: confirm_cash_payment (caja)
   tarjeta:  confirm_card_payment (webhook Stripe)
                    │   ← aquí se asigna el número de serie y se encola la impresión
                confirmed ──► ready ──► served          (set_order_status, caja)
                    │
                    └──► cancelled   (sólo owner/admin; conserva su número)
```

**Número de serie.** Se asigna al confirmar el pago, no al crear el pedido, para
que las comandas impresas sean correlativas y sin huecos por pedidos abandonados.
`next_daily_number()` hace un UPSERT sobre `daily_counters`, que bloquea la fila
del día: dos cobros simultáneos nunca reciben el mismo número (probado con 60
llamadas concurrentes). Además `orders` tiene `unique(serial)` y
`unique(service_date, daily_number)`. El día se calcula en la zona horaria del
local; si se quiere que lo cobrado a la 1:30 cuente para el día anterior, subir
`restaurant_settings.day_cutoff_hour` (p. ej. a 4).

## Quién puede hacer qué (RLS)

| | anon (comensal) | cashier | owner | admin |
|---|---|---|---|---|
| Leer carta activa, alérgenos, settings | ✓ | ✓ | ✓ | ✓ |
| Ver mesas / tokens | ✗ | ✓ | ✓ | ✓ |
| Crear pedido | sólo `create_order` con token válido | | | |
| Ver pedidos, pagos, informes | sólo el suyo vía `get_order_status` | ✓ | ✓ | ✓ |
| Cobrar efectivo, marcar listo/servido, reimprimir, marcar agotado | | ✓ | ✓ | ✓ |
| Anular pedido ya cobrado | | ✗ | ✓ | ✓ |
| Editar carta, mesas, settings | | ✗ | ✓ | ✓ |
| Dar de alta personal | | ✗ | sólo cajeros | ✓ |

Los comensales nunca escriben en tablas: `create_order` valida el token, calcula
los precios en el servidor (no se fía del precio del móvil) y limita a 5 pedidos
pendientes por mesa cada 30 min. Todas las escrituras de pedidos pasan por RPC.

## Funciones (RPC) — `supabase.rpc('nombre', {...})`

**Comensal (anon)**
- `get_table(p_token)` → `table_id, number, label, ordering_enabled`. Vacío si el token no vale.
- `create_order(p_table_token, p_payment_method 'cash'|'card', p_items, p_customer_note?, p_customer_name?)` → `order_id, total_cents, status`. Con tarjeta el nombre es obligatorio (`CUSTOMER_NAME_REQUIRED`).
  `p_items = [{"product_id": "...", "quantity": 2, "notes": "sin cebolla"}]`.
  Errores: `ORDERING_DISABLED`, `INVALID_TABLE`, `INVALID_ITEMS`, `PRODUCT_UNAVAILABLE:<id>`, `INVALID_QUANTITY`, `TOO_MANY_PENDING_ORDERS`.
- `get_order_status(p_order_id, p_table_token)` → estado, serie, total y líneas. El móvil guarda `order_id` en localStorage y consulta cada pocos segundos.

**Caja (authenticated con perfil de personal)**
- `confirm_cash_payment(p_order_id, p_customer_name?)` → nombre obligatorio en pedidos de mesa si el comensal no lo puso; registra el cobro, asigna serie y encola impresión. Idempotente.
- `create_counter_order(p_channel, p_payment_method, p_items, p_customer_note?, p_tendered_cents?, p_table_id?, p_customer_name?)` → pedido
  formado en la caja para quien no usa el móvil, cobrado en el acto. Devuelve la fila de `orders` ya confirmada (serie + impresión).
  `p_channel`: `'bar'` | `'takeaway'` | `'table'` (este último con `p_table_id`, sale como "Mesa N").
  `p_payment_method`: `'cash'` | `'terminal'` (datáfono del local, no pasa por Stripe). `p_tendered_cents`: entregado en efectivo, opcional.
  Errores: `INVALID_CHANNEL`, `INVALID_TABLE`, `INVALID_PAYMENT_METHOD`, `INVALID_ITEMS`, `PRODUCT_UNAVAILABLE:<id>`, `INVALID_QUANTITY`, `TENDERED_TOO_LOW`.
  No depende de "Pedidos abiertos" (ese interruptor sólo cierra las mesas). Guarda quién lo creó en `orders.created_by`.
- `set_order_status(p_order_id, 'ready'|'served')`
- `cancel_order(p_order_id, p_reason?)`
- `request_reprint(p_order_id)`
- `set_product_available(p_product_id, p_available)`
- `current_staff_role()` → para que el frontend sepa qué panel mostrar.

**Agente de impresión (PC de caja, logueado como un usuario cashier)**
- `claim_print_jobs(p_limit)` → `job_id, is_reprint, ticket` (JSON con serie, mesa, líneas, notas, total). Usa `SKIP LOCKED`; reintenta fallidos hasta 5 veces y recupera trabajos "colgados" más de 2 min.
- `complete_print_job(p_job_id, p_ok, p_error?)`
- Se puede escuchar Realtime en `print_jobs` (INSERT) para imprimir al instante y hacer `claim` además cada 30 s por si se pierde un evento.

**Backend / Edge Functions (service_role)**
1. `register_card_payment(p_order_id, p_provider_ref)` → devuelve el importe a cobrar. Llamarlo tras crear el PaymentIntent de Stripe (metadata `order_id`).
2. Webhook `payment_intent.succeeded` → `confirm_card_payment(p_provider_ref, p_amount_cents, p_raw)`. Comprueba importe; idempotente ante webhooks repetidos.
3. Webhook `payment_intent.payment_failed` → `fail_card_payment(p_provider_ref, p_raw)`. El pedido sigue `pending` para reintentar.
4. `expire_stale_card_orders()` con pg_cron cada 10 min:
   `select cron.schedule('expire-card-orders', '*/10 * * * *', 'select public.expire_stale_card_orders()');`

## Realtime

`orders` y `print_jobs` están en la publicación `supabase_realtime` (RLS aplica, sólo personal).
La caja se suscribe a `orders`:
- INSERT con `payment_method = 'cash'` → aviso "pedido en efectivo pendiente de cobro".
- UPDATE a `status = 'confirmed'` con `payment_method = 'card'` → aviso "pagado con tarjeta" (la comanda ya se imprime sola).

## Informes (vistas, para los PDF)

Sólo personal. Ventas = `confirmed`, `ready`, `served`; lo anulado tras cobrar va aparte.

- `report_orders` — una fila por comanda numerada (serie, mesa, método, total, neto, IVA, tiempos, cajero, `channel`, `from_till`).
  `table_number` es null en barra / para llevar.
- `report_daily` — por `service_date`: nº comandas, total, neto, IVA, efectivo (`cash_cents`), tarjeta online Stripe (`card_cents`),
  datáfono (`terminal_cents`), por origen (`table_cents`, `bar_cents`, `takeaway_cents`), ticket medio, anulados, primer/último número.
- `report_monthly` (`month` = día 1 del mes) y `report_yearly` (`year`).
- `report_product_sales_daily` — unidades e importe por producto y día.

Ejemplo: `supabase.from('report_daily').select('*').gte('service_date','2026-12-01').lte('service_date','2026-12-31')`.

## Puesta en marcha

**Sin instalar nada (recomendado para un proyecto nuevo):** Supabase → SQL Editor → pegar
`supabase/instalar-supabase.sql` entero → Run. Incluye todas las migraciones, la carta real y las
mesas 1–31, cada parte en su propia transacción. Se regenera con `scripts/build-instalar-supabase.sh`
cada vez que se añada una migración (no editarlo a mano).

Con la CLI:

```bash
supabase link --project-ref <ref>
supabase db push            # aplica las migraciones
```
Crear el primer admin (sin correo): en Vercel poner `ADMIN_INITIAL_KEY=<clave de 6+ caracteres>`,
entrar en `/login` → Administrador con esa clave (crea la cuenta) y, ya dentro, cambiarla en el panel.
Mientras exista un administrador, esa variable se ignora; se puede borrar.

## Acceso del personal sin correo (migración `20261213000100_staff_access.sql`)

- Administrador y dueño entran con **su clave** (6+ caracteres). El camarero **elige su nombre** en `/login` y teclea **su PIN** (4–8 cifras, distinto para cada camarero activo).
- Claves y PIN en `staff_secrets` con bcrypt (`pgcrypto`). La tabla no es legible por anon/authenticated.
- `set_staff_secret(user_id, secret)`: admin cambia cualquiera; dueño la suya y la de camareros; camarero ninguna. También service_role y el SQL editor.
- `verify_staff_secret(kind, user_id, secret)` (sólo service_role, la llama `/api/acceso`): bloqueo por objetivo (cada camarero, y los roles admin/dueño): 4 fallos libres, desde el 5º bloquea 30 s, 1 min, 2 min… hasta 1 h. Acertar o cambiar la clave pone el contador a cero.
- `list_login_staff()` (anon): nombres de camareros activos con PIN, para la pantalla de acceso.
- Por detrás sigue habiendo usuarios de Supabase Auth (RLS usa `auth.uid()`), pero sintéticos: email interno `<uuid>@personal.don-simon.local` que nadie ve y contraseña aleatoria que nadie conoce. `/api/acceso` verifica la clave y abre la sesión generando y canjeando un enlace mágico en el servidor (no se envía ningún correo).
- Altas: `/api/staff` con `{ full_name, role, secret }`.
- El agente de impresión puede entrar igual que un camarero (`POST /api/acceso` con `kind: "cashier"`).
Para imágenes de productos, crear un bucket público `menu` en Storage y guardar la URL en `products.image_url`.

## Pruebas

`scripts/test-db.sh` levanta un Postgres temporal (15+), simula lo mínimo de Supabase
(`supabase/tests/supabase_stub.sql`), aplica migraciones + seed y ejecuta
`supabase/tests/smoke_test.sql` y `supabase/tests/staff_access_test.sql` (claves/PIN y bloqueo): permisos por rol, cálculo de totales, serie,
idempotencia de cobros y webhooks, impresión e informes. No se puede ejecutar como root.
