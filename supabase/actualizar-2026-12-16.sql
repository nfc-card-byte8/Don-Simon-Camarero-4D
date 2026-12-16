-- ============================================================================
-- ACTUALIZACIÓN 16/12/2026 para el proyecto de Supabase YA INSTALADO
-- Supabase → SQL Editor → New query → pegar TODO este archivo → Run.
-- Se puede ejecutar más de una vez sin problema.
--   1) Nombre del cliente opcional (pedido con tarjeta y cobro en efectivo)
--   2) Bucket «menu» para las fotos de la carta
--   3) Tarea cada 10 min que anula pedidos con tarjeta abandonados
-- ============================================================================

-- 20261215000200_customer_name_optional.sql
begin;
-- =============================================================================
-- Nombre del cliente OPCIONAL (decisión de Pedro, 2026-12-15)
-- Antes: obligatorio al pagar con tarjeta (create_order) y al cobrar en
-- efectivo un pedido de mesa (confirm_cash_payment). Ahora siempre opcional:
-- si se escribe se guarda y sale en tarjeta, ticket, comanda e informes.
-- Mismas firmas y permisos; sólo se quitan las comprobaciones.
-- =============================================================================

create or replace function public.create_order(
  p_table_token     text,
  p_payment_method  public.payment_method,
  p_items           jsonb,
  p_customer_note   text default null,
  p_customer_name   text default null
)
returns table (order_id uuid, total_cents integer, status public.order_status)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_table     public.tables%rowtype;
  v_settings  public.restaurant_settings%rowtype;
  v_order_id  uuid;
  v_item      jsonb;
  v_product   public.products%rowtype;
  v_qty       integer;
  v_total     integer := 0;
  v_recent    integer;
  v_name      text := public.clean_customer_name(p_customer_name);
begin
  select * into v_settings from public.restaurant_settings;
  if not v_settings.ordering_enabled then
    raise exception 'ORDERING_DISABLED' using errcode = 'P0001';
  end if;

  select * into v_table from public.tables t where t.token = p_table_token and t.active;
  if not found then
    raise exception 'INVALID_TABLE' using errcode = 'P0001';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 40 then
    raise exception 'INVALID_ITEMS' using errcode = 'P0001';
  end if;

  -- Antispam básico: máx. 5 pedidos pendientes por mesa en 30 minutos.
  select count(*) into v_recent
  from public.orders o
  where o.table_id = v_table.id and o.status = 'pending'
    and o.created_at > now() - interval '30 minutes';
  if v_recent >= 5 then
    raise exception 'TOO_MANY_PENDING_ORDERS' using errcode = 'P0001';
  end if;

  insert into public.orders (table_id, payment_method, vat_rate, customer_note, customer_name)
  values (v_table.id, p_payment_method, v_settings.vat_rate, nullif(trim(left(p_customer_note, 500)), ''), v_name)
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    begin
      v_qty := (v_item ->> 'quantity')::integer;
      select * into v_product from public.products p
      where p.id = (v_item ->> 'product_id')::uuid;
    exception when others then
      raise exception 'INVALID_ITEMS' using errcode = 'P0001';
    end;

    if v_product.id is null or not v_product.active or not v_product.available then
      raise exception 'PRODUCT_UNAVAILABLE:%', coalesce(v_item ->> 'product_id', '?') using errcode = 'P0001';
    end if;
    if v_qty is null or v_qty < 1 or v_qty > 50 then
      raise exception 'INVALID_QUANTITY' using errcode = 'P0001';
    end if;

    insert into public.order_items (order_id, product_id, product_name, unit_price_cents, quantity, notes)
    values (v_order_id, v_product.id, v_product.name_es, v_product.price_cents, v_qty,
            nullif(trim(left(v_item ->> 'notes', 200)), ''));

    v_total := v_total + v_product.price_cents * v_qty;
    v_product := null;
  end loop;

  update public.orders o set total_cents = v_total where o.id = v_order_id;

  return query select v_order_id, v_total, 'pending'::public.order_status;
end;
$$;

create or replace function public.confirm_cash_payment(p_order_id uuid, p_customer_name text default null)
returns public.orders
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_name  text := public.clean_customer_name(p_customer_name);
begin
  if not public.is_staff() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_order.payment_method <> 'cash' then
    raise exception 'NOT_A_CASH_ORDER' using errcode = 'P0001';
  end if;
  if v_order.status <> 'pending' then
    return v_order;   -- idempotente
  end if;

  v_name := coalesce(v_name, v_order.customer_name);
  update public.orders o set customer_name = v_name where o.id = p_order_id;

  insert into public.payments (order_id, method, status, amount_cents, received_by)
  values (p_order_id, 'cash', 'succeeded', v_order.total_cents, auth.uid());

  return public._confirm_order(p_order_id, auth.uid());
end;
$$;

commit;

-- 20261216000100_storage_menu.sql
begin;
-- Fotos de la carta: el panel sube las imágenes al bucket público "menu" de
-- Supabase Storage (api-supabase.ts → uploadImage). Ninguna migración lo creaba,
-- así que en un proyecto nuevo subir una foto fallaba con «Bucket not found».
-- Lectura: pública (las fotos salen en la carta del comensal, sin login).
-- Escritura: sólo dueño y soporte técnico, igual que editar la carta.
-- Si el proyecto no tiene Storage (tests con el stub de Postgres) no hace nada.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'Sin Supabase Storage: se omite el bucket menu';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('menu', 'menu', true, 5 * 1024 * 1024,
          array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'])
  on conflict (id) do update
    set public = true,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

  drop policy if exists "menu: staff sube fotos" on storage.objects;
  drop policy if exists "menu: staff cambia fotos" on storage.objects;
  drop policy if exists "menu: staff borra fotos" on storage.objects;

  create policy "menu: staff sube fotos" on storage.objects
    for insert to authenticated
    with check (bucket_id = 'menu' and public.has_role('owner', 'admin'));
  create policy "menu: staff cambia fotos" on storage.objects
    for update to authenticated
    using (bucket_id = 'menu' and public.has_role('owner', 'admin'))
    with check (bucket_id = 'menu' and public.has_role('owner', 'admin'));
  create policy "menu: staff borra fotos" on storage.objects
    for delete to authenticated
    using (bucket_id = 'menu' and public.has_role('owner', 'admin'));
end;
$$;

-- has_role se usa desde las políticas de Storage con el rol authenticated.
grant execute on function public.has_role(public.staff_role[]) to authenticated;

commit;

-- 20261216000200_cron_expire_card_orders.sql
begin;
-- Los pedidos con tarjeta que el comensal abandona sin pagar se quedaban para
-- siempre en la caja («Esperando pago con tarjeta»): expire_stale_card_orders()
-- existía pero nadie la programaba. pg_cron viene en Supabase (también en Free):
-- cada 10 minutos anula los que superan card_order_ttl_minutes (30 por defecto).
-- Si pg_cron no está disponible (tests con Postgres pelado) no hace nada.
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no disponible: se omite la tarea programada';
    return;
  end if;
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'expire-card-orders';
  perform cron.schedule('expire-card-orders', '*/10 * * * *', 'select public.expire_stale_card_orders()');
end;
$$;

commit;
