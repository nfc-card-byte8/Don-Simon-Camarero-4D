# API del backend (pedidos y pagos)

Contrato entre el frontend (Next.js, carpeta `web/`) y el backend (Supabase).
El esquema y las RPC de base de datos están en [database.md](database.md); aquí
se resume cómo usarlas desde cada pantalla y se documentan las dos Edge
Functions de pago con Stripe.

- **Importes**: siempre en céntimos (`integer`), IVA (10 %) incluido.
- **Errores**: las RPC devuelven el código en `error.message` (p. ej. `INVALID_TABLE`,
  `PRODUCT_UNAVAILABLE:<id>`); las Edge Functions responden `{ "error": "CODIGO" }`
  con un estado HTTP 4xx/5xx. El frontend traduce el código a un texto.
- **Clientes**: `supabase-js` con la clave pública (*publishable* / anon). Nunca la clave secreta en el navegador.

## 1. Móvil del comensal (sin login)

URL del QR / NFC: `https://<dominio>/m/<table_token>`.

| Paso | Llamada | Notas |
|---|---|---|
| Mesa | `rpc('get_table', { p_token })` | Vacío ⇒ QR no válido. `ordering_enabled=false` ⇒ "cocina cerrada". |
| Carta | `from('categories')`, `from('products')`, `from('product_allergens')` | Sólo filas `active`. `available=false` ⇒ "agotado". |
| Pedir | `rpc('create_order', { p_table_token, p_payment_method: 'cash' \| 'card', p_items, p_customer_note })` | Devuelve `order_id`, `total_cents`. Guardar `order_id` en `localStorage`. |
| Pagar con tarjeta | `POST create-payment-intent` (abajo) + Stripe.js | Sólo si `p_payment_method='card'`. |
| Estado | `rpc('get_order_status', { p_order_id, p_table_token })` cada 3–5 s | `pending` → `confirmed` (muestra `serial`) → `ready` → `served`, o `cancelled`. |

### Efectivo
Tras `create_order(..., 'cash')` mostrar "Pedido enviado. Paga en caja" y el total.
El pedido aparece en caja en tiempo real; al cobrar, la caja lo confirma.

### Tarjeta, Google Pay, Apple Pay

```
móvil                         create-payment-intent        Stripe                 stripe-webhook / BD
  │ create_order('card') ───────────────────────────────────────────────────────►  orders (pending)
  │ POST {order_id, table_token} ──► crea/reutiliza PaymentIntent ──► Stripe
  │ ◄── {client_secret, amount_cents}       register_card_payment ─────────────►  payments (pending)
  │ stripe.confirmPayment(...) ─────────────────────────────────► cobra
  │                                                              │ payment_intent.succeeded
  │                                                              └──────────────►  confirm_card_payment
  │                                                                                 → serie dd/mm/aaaa/n
  │ get_order_status (sondeo) ◄──────────────────────────────────────────────────  → print_jobs (comanda)
```

#### `POST {SUPABASE_URL}/functions/v1/create-payment-intent`

Cabeceras: `Content-Type: application/json` y `apikey` / `Authorization: Bearer <clave pública>`
(con `supabase.functions.invoke('create-payment-intent', { body })` se ponen solas).
CORS abierto (o restringido con `ALLOWED_ORIGIN`).

Petición:
```json
{ "order_id": "uuid del pedido", "table_token": "token de la mesa" }
```

Respuesta `200`:
```json
{
  "client_secret": "pi_..._secret_...",
  "amount_cents": 1500,
  "currency": "eur",
  "payment_intent_id": "pi_..."
}
```

Es **idempotente**: si el comensal recarga la página o pulsa dos veces, devuelve
el mismo PaymentIntent mientras siga pagable. Si un pago falla (tarjeta
rechazada) el mismo PaymentIntent sirve para reintentar.

| HTTP | `error` | Qué mostrar |
|---|---|---|
| 400 | `INVALID_REQUEST` | Falta `order_id` (uuid) o `table_token`. |
| 404 | `ORDER_NOT_FOUND` | El pedido no existe o no es de esa mesa. |
| 409 | `ORDER_NOT_PAYABLE` | El pedido es en efectivo, o cambió mientras se creaba el pago. |
| 409 | `ORDER_CANCELLED` | Caducó (30 min sin pagar) o lo anuló la caja: hacer pedido nuevo. |
| 409 | `ORDER_ALREADY_PAID` | Ya está pagado: ir a la pantalla de estado. |
| 409 | `AMOUNT_TOO_SMALL` | Total < 0,50 € (mínimo de Stripe): pagar en efectivo. |
| 500 | `INTERNAL_ERROR` | Reintentar. |

#### En el navegador (Stripe.js)

- Clave pública: `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (`pk_test_...` en pruebas).
- `elements = stripe.elements({ clientSecret })` y:
  - **Express Checkout Element** para los botones de Google Pay / Apple Pay.
  - **Payment Element** (opcional) para teclear la tarjeta si el móvil no tiene cartera.
- El PaymentIntent sólo admite `card` (Google Pay y Apple Pay son carteras de tarjeta).
  Así no aparecen otros métodos con otras comisiones.
- `stripe.confirmPayment({ elements, clientSecret, confirmParams: { return_url: 'https://<dominio>/m/<token>/pedido/<order_id>' } })`.
- Tras confirmar **no** dar el pedido por pagado: sondear `get_order_status` hasta
  `confirmed` (lo marca el webhook, normalmente en 1–3 s). Si pasan ~30 s, mostrar
  "Estamos confirmando tu pago" y seguir sondeando.
- Si el pedido aparece `cancelled` tras pagar (pagó un pedido ya caducado), el
  backend **ya ha devuelto el dinero automáticamente**: mostrar "Pago devuelto, haz el pedido de nuevo".

## 2. Caja (cajero, dueño, admin — con login de Supabase Auth)

| Acción | Llamada |
|---|---|
| Qué panel mostrar | `rpc('current_staff_role')` → `admin` \| `owner` \| `cashier` \| `null` |
| Lista de pedidos en vivo | `from('orders').select('*, order_items(*), tables(number,label)')` + Realtime en `orders` |
| **Cobrar efectivo** | `rpc('confirm_cash_payment', { p_order_id })` → asigna serie y encola la comanda. Idempotente. |
| **Nuevo pedido en caja** | `rpc('create_counter_order', { p_channel: 'bar'\|'takeaway'\|'table', p_payment_method: 'cash'\|'terminal', p_items, p_customer_note, p_tendered_cents, p_table_id })` → pedido ya cobrado y numerado (barra, para llevar o mesa N; efectivo o datáfono). |
| Cocina avisa / llevado a mesa | `rpc('set_order_status', { p_order_id, p_status: 'ready' \| 'served' })` |
| Anular | `rpc('cancel_order', { p_order_id, p_reason })` (cajero sólo `pending`; dueño/admin también cobrados) |
| Reimprimir | `rpc('request_reprint', { p_order_id })` |
| Agotado | `rpc('set_product_available', { p_product_id, p_available })` |

El cobro en efectivo **no necesita Edge Function**: la RPC ya comprueba que quien
llama es personal y es atómica.

Avisos en caja (Realtime sobre `orders`):
- INSERT con `payment_method='cash'` → "Mesa X: pedido en efectivo, pendiente de cobro" + botón **Cobrar**.
- UPDATE a `status='confirmed'` con `payment_method='card'` → "Mesa X: pagado con tarjeta".

### Impresión (provisional)
Hasta tener el agente de impresión (modelo de impresora pendiente), la caja muestra
la comanda en pantalla con un botón **Imprimir** (impresión del navegador). Para
no dejar trabajos colgados, la pantalla puede consumir la misma cola:
`rpc('claim_print_jobs')` → imprimir → `rpc('complete_print_job', { p_job_id, p_ok })`.
Cuando exista el agente ESC/POS usará exactamente estas dos llamadas.

### Informes y PDF
Vistas `report_orders`, `report_daily`, `report_monthly`, `report_yearly`,
`report_product_sales_daily` (ver database.md). El PDF se genera en el navegador
del panel del dueño (sin servidor ni coste).

## 3. Stripe → `POST {SUPABASE_URL}/functions/v1/stripe-webhook`

Sólo la llama Stripe. Verifica la firma `Stripe-Signature` con `STRIPE_WEBHOOK_SECRET`
(400 si no es válida). Ignora PaymentIntents que no sean de esta app
(`metadata.source = 'don-simon-camarero'`).

| Evento | Acción |
|---|---|
| `payment_intent.succeeded` | `confirm_card_payment` → pedido `confirmed`, serie, comanda en cola. |
| `payment_intent.payment_failed` | `fail_card_payment` → el pedido sigue `pending`, se puede reintentar. |
| `payment_intent.canceled` | Igual que `payment_failed`. |

- Idempotente: Stripe reenvía eventos y la BD no duplica número ni comanda.
- Si el pedido ya no se puede confirmar (caducado/anulado antes de pagar, o
  importe distinto) **reembolsa automáticamente** y marca el pago `refunded`.
- Si el pedido se anuló *después* de cobrarse (dueño), no reembolsa solo: el
  reembolso lo hace el dueño desde el panel de Stripe.
- Fallo de base de datos ⇒ 500 y Stripe reintenta durante 3 días.

## 4. Configuración y despliegue

### Variables

| Variable | Dónde | Valor |
|---|---|---|
| `STRIPE_SECRET_KEY` | Secretos de Edge Functions | `sk_test_...` (pruebas) / `sk_live_...` |
| `STRIPE_WEBHOOK_SECRET` | Secretos de Edge Functions | `whsec_...` del endpoint del webhook |
| `ALLOWED_ORIGIN` | Secretos (opcional) | `https://<dominio>` para restringir CORS |
| `STRIPE_CURRENCY` | Secretos (opcional) | `eur` por defecto |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEYS` / `SUPABASE_SERVICE_ROLE_KEY` | Los pone Supabase | — |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Frontend | Clave pública |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Frontend | `pk_test_...` / `pk_live_...` |
| `NEXT_PUBLIC_PAYMENTS_URL` | Frontend (opcional) | `{SUPABASE_URL}/functions/v1/create-payment-intent` (valor por defecto) |

Plantilla: `supabase/functions/.env.example` (copiar a `.env`, que no se sube a Git).

### Pasos

```bash
supabase link --project-ref <ref>
supabase db push                                   # migraciones (database.md)

supabase secrets set STRIPE_SECRET_KEY=sk_test_... STRIPE_WEBHOOK_SECRET=whsec_...
# Ambas sin verificación JWT: el comensal no tiene sesión (se valida el token de mesa)
# y a Stripe se le verifica la firma.
supabase functions deploy create-payment-intent --no-verify-jwt
supabase functions deploy stripe-webhook --no-verify-jwt
```

Sin CLI (como se hizo en el proyecto real): `scripts/bundle-functions.sh` genera
`supabase/dashboard-bundles/<función>.ts`, un solo archivo por función. En Supabase →
Edge Functions → Deploy a new function → Via Editor, pegarlo, poner el nombre exacto
(`create-payment-intent` / `stripe-webhook`), desplegar y en *Settings* desactivar
**Verify JWT**. Los secretos se ponen en Edge Functions → Secrets. Regenerar y volver
a pegar cada vez que cambie el código de `supabase/functions/`.

En el SQL editor, programar la caducidad de pedidos con tarjeta sin pagar:
```sql
select cron.schedule('expire-card-orders', '*/10 * * * *', 'select public.expire_stale_card_orders()');
```

En Stripe (modo prueba):
1. Developers → Webhooks → Add endpoint: `https://<ref>.supabase.co/functions/v1/stripe-webhook`,
   eventos `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`.
   Copiar el *signing secret* a `STRIPE_WEBHOOK_SECRET`.
2. Settings → Payment methods: activar Apple Pay y Google Pay.
3. Settings → Payment method domains: registrar el dominio de la web (necesario
   para que salga Apple Pay; Google Pay funciona en Chrome sin más).
4. Probar en local: `stripe listen --forward-to http://127.0.0.1:54321/functions/v1/stripe-webhook`.
   Tarjeta de prueba `4242 4242 4242 4242`.

### Coste
Supabase free + Stripe sin cuota mensual: sólo comisión por cobro con tarjeta
(revisar tarifa vigente en stripe.com/es/pricing; para tarjetas europeas
estándar ronda el 1,5 % + 0,25 €). El efectivo no tiene coste.

### Pruebas

```bash
scripts/test-db.sh          # base de datos (no como root)
scripts/test-functions.sh   # flujos de pago contra Postgres real + Stripe simulado (requiere Deno 2)
```
