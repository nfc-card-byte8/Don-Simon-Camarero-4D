# Don Simón · App web (carta, caja, paneles)

Next.js 16 (App Router) + Supabase JS. Mobile-first, sin login para el comensal.
Pensada para **Vercel (plan gratuito)** con **Supabase (plan gratuito)**: coste 0 €.

## Rutas

| Ruta | Quién | Qué hace |
|---|---|---|
| `/m/<token>` | Comensal (QR / NFC) | Carta ES/EN con alérgenos y filtro, carrito, elegir efectivo o tarjeta/Google Pay/Apple Pay |
| `/m/<token>/pedido/<id>` | Comensal | Pago con Stripe (si es tarjeta) y estado del pedido en vivo (pendiente → cocina → listo → servido) |
| `/mesa/<token>` | — | Alias que redirige a `/m/<token>` |
| `/login` | Personal | Email + contraseña (Supabase Auth) |
| `/panel` | Caja, dueño, admin | **Caja**: pedidos en tiempo real, cobrar efectivo (doble toque), cola de impresión, listo/servido, anular, historial del día |
| `/panel/comanda/<id>` | Personal | Comanda en formato ticket 80 mm: imprimir, reimprimir por cola, PDF |
| `/panel/carta` | Caja (sólo agotados) / dueño | Categorías y productos ES/EN, precio, foto, alérgenos, visible/agotado |
| `/panel/mesas` | Dueño | Mesas, QR imprimibles, enlace para grabar en NFC, regenerar código |
| `/panel/informes` | Dueño | Informes por día / mes / año con PDF (y PDF por comanda) |
| `/panel/ajustes` | Dueño | Nombre, abrir/cerrar pedidos desde mesa, alta de cajeros |
| `/admin`, `/admin/sistema` | Admin (nosotros) | Personal de todos los roles, estado de configuración, IVA / cambio de día / caducidad, cola de impresión |

La seguridad real la ponen las políticas RLS y las funciones RPC de Supabase
(`docs/database.md`); la web sólo oculta lo que cada rol no puede usar.

## Modo demo

Sin variables de Supabase, la app arranca en **modo demo**: datos de ejemplo
(carta, 6 mesas, ~60 días de ventas) guardados en `localStorage`, con las mismas
reglas que la base de datos. Abre `/m/demo-mesa-3` en una pestaña y `/login` →
«Caja» en otra: los pedidos llegan en directo entre pestañas. Sirve para enseñar
la app al cliente antes de tener backend. Se reinicia desde `/admin/sistema`.

## Desarrollo

```bash
cd web
cp .env.example .env.local   # o déjalo vacío para modo demo
npm install
npm run dev                  # http://localhost:3000
npm run build && npm run lint
```

## Despliegue en Vercel

1. Importar el repo en Vercel, **Root Directory = `web`**.
2. Variables de entorno: ver `.env.example`.
3. En Supabase: aplicar migraciones (`docs/database.md`), crear bucket público
   `menu` (fotos de productos) y dar de alta el primer admin.
4. Pagos: desplegar las Edge Functions del backend (`docs/api.md`) y, para Apple Pay,
   verificar el dominio en el panel de Stripe.

## Impresión de comandas

Al confirmarse un pago (efectivo en caja o tarjeta vía webhook), la base de datos
encola un trabajo en `print_jobs`. La caja lo consume con `claim_print_jobs` /
`complete_print_job` y abre la impresión del navegador en formato ticket 80 mm:

- **Manual**: aviso «N comandas pendientes de imprimir» → *Imprimir ahora*. Al cobrar
  en efectivo se imprime en el mismo clic.
- **Automática sin coste**: activar *Auto-imprimir* y abrir Chrome con
  `--kiosk-printing` (imprime en la impresora predeterminada sin diálogo).
- Más adelante, un agente ESC/POS en el PC de caja podrá usar la misma cola.
