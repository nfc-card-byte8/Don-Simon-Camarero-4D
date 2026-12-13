-- =============================================================================
-- Venta en barra / para llevar (1/2): nuevos valores de enum.
-- Va en un archivo aparte porque Postgres no deja usar un valor de enum recién
-- añadido dentro de la misma transacción en la que se crea.
-- =============================================================================

-- 'terminal' = datáfono del local (TPV bancario externo). El camarero cobra en el
-- datáfono y confirma en la caja; no pasa por Stripe.
alter type public.payment_method add value if not exists 'terminal';

-- Origen del pedido: desde la mesa (QR/NFC), en barra o para llevar.
create type public.order_channel as enum ('table', 'bar', 'takeaway');
