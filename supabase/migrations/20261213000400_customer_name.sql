-- =============================================================================
-- Nombre del cliente en cada pedido ("Mesa 1 · Juan")
-- Sólo un dato operativo para que la caja y el camarero sepan a quién llevar
-- cada comanda. No se pide nada más (ni apellidos, ni teléfono, ni correo).
--
--   Tarjeta (Google Pay / Apple Pay): el comensal escribe su nombre en el
--     carrito, ANTES de pagar. Obligatorio. Así el pedido nunca se queda sin
--     nombre aunque el cliente cierre la app nada más pagar.
--   Efectivo desde la mesa: el comensal puede ponerlo (opcional); al cobrar,
--     la caja lo confirma o lo escribe. Obligatorio para confirmar el cobro.
--   Pedido creado en caja (barra, para llevar, mesa): opcional.
-- =============================================================================

alter table public.orders
  add column customer_name text
  check (customer_name is null
         or (char_length(customer_name) between 1 and 40 and customer_name = btrim(customer_name)));

-- Limpia lo que escribe la gente: sin caracteres de control, espacios
-- normalizados, máximo 40 caracteres. Vacío => null.
create or replace function public.clean_customer_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(left(btrim(regexp_replace(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g')), 40)), '');
$$;

-- ---------------------------------------------------------------------------
-- COMENSAL: crear pedido (+ p_customer_name; obligatorio si paga con tarjeta)
-- ---------------------------------------------------------------------------
drop function public.create_order(text, public.payment_method, jsonb, text);

create function public.create_order(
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

  if p_payment_method = 'card' and v_name is null then
    raise exception 'CUSTOMER_NAME_REQUIRED' using errcode = 'P0001';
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

grant execute on function public.create_order(text, public.payment_method, jsonb, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- COMENSAL: estado de su pedido (+ customer_name al final)
-- ---------------------------------------------------------------------------
drop function public.get_order_status(uuid, text);

create function public.get_order_status(p_order_id uuid, p_table_token text)
returns table (
  order_id uuid, status public.order_status, serial text,
  payment_method public.payment_method, total_cents integer, created_at timestamptz,
  items jsonb, customer_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.status, o.serial, o.payment_method, o.total_cents, o.created_at,
         coalesce((select jsonb_agg(jsonb_build_object(
                     'product_name', i.product_name, 'quantity', i.quantity,
                     'unit_price_cents', i.unit_price_cents, 'notes', i.notes)
                   order by i.created_at)
                   from public.order_items i where i.order_id = o.id), '[]'::jsonb),
         o.customer_name
  from public.orders o
  join public.tables t on t.id = o.table_id
  where o.id = p_order_id and t.token = p_table_token;
$$;

grant execute on function public.get_order_status(uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- CAJA: confirmar cobro en efectivo (+ nombre del cliente)
-- Si el comensal ya lo puso, p_customer_name puede corregirlo o ir vacío.
-- Pedido de mesa sin nombre => CUSTOMER_NAME_REQUIRED.
-- ---------------------------------------------------------------------------
drop function public.confirm_cash_payment(uuid);

create function public.confirm_cash_payment(p_order_id uuid, p_customer_name text default null)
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
  if v_name is null and v_order.channel = 'table' then
    raise exception 'CUSTOMER_NAME_REQUIRED' using errcode = 'P0001';
  end if;
  update public.orders o set customer_name = v_name where o.id = p_order_id;

  insert into public.payments (order_id, method, status, amount_cents, received_by)
  values (p_order_id, 'cash', 'succeeded', v_order.total_cents, auth.uid());

  return public._confirm_order(p_order_id, auth.uid());
end;
$$;

grant execute on function public.confirm_cash_payment(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- CAJA: pedido creado en la pantalla TPV (+ nombre opcional al final)
-- ---------------------------------------------------------------------------
drop function public.create_counter_order(public.order_channel, public.payment_method, jsonb, text, integer, uuid);

create function public.create_counter_order(
  p_channel         public.order_channel,
  p_payment_method  public.payment_method,
  p_items           jsonb,
  p_customer_note   text    default null,
  p_tendered_cents  integer default null,
  p_table_id        uuid    default null,
  p_customer_name   text    default null
)
returns public.orders
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_settings  public.restaurant_settings%rowtype;
  v_order_id  uuid;
  v_item      jsonb;
  v_product   public.products%rowtype;
  v_qty       integer;
  v_total     integer := 0;
begin
  if not public.is_staff() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_channel is null or (p_channel = 'table') <> (p_table_id is not null) then
    raise exception 'INVALID_CHANNEL' using errcode = 'P0001';
  end if;
  if p_table_id is not null and not exists (select 1 from public.tables t where t.id = p_table_id and t.active) then
    raise exception 'INVALID_TABLE' using errcode = 'P0001';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'terminal') then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = 'P0001';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 40 then
    raise exception 'INVALID_ITEMS' using errcode = 'P0001';
  end if;

  select * into v_settings from public.restaurant_settings;

  insert into public.orders (table_id, channel, payment_method, vat_rate, customer_note, created_by, customer_name)
  values (p_table_id, p_channel, p_payment_method, v_settings.vat_rate, nullif(trim(left(p_customer_note, 500)), ''), auth.uid(),
          public.clean_customer_name(p_customer_name))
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

  if p_payment_method = 'cash' and p_tendered_cents is not null and p_tendered_cents < v_total then
    raise exception 'TENDERED_TOO_LOW' using errcode = 'P0001';
  end if;

  insert into public.payments (order_id, method, status, amount_cents, received_by, tendered_cents)
  values (v_order_id, p_payment_method, 'succeeded', v_total, auth.uid(),
          case when p_payment_method = 'cash' then p_tendered_cents end);

  return public._confirm_order(v_order_id, auth.uid());
end;
$$;

revoke all on function public.create_counter_order(public.order_channel, public.payment_method, jsonb, text, integer, uuid, text) from public, anon;
grant execute on function public.create_counter_order(public.order_channel, public.payment_method, jsonb, text, integer, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Impresión: la comanda lleva el nombre del cliente
-- ---------------------------------------------------------------------------
create or replace function public.claim_print_jobs(p_limit integer default 5)
returns table (job_id uuid, is_reprint boolean, ticket jsonb)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  return query
  with claimed as (
    update public.print_jobs j
       set status = 'printing', attempts = j.attempts + 1
     where j.id in (
       select j2.id from public.print_jobs j2
        where j2.status = 'pending'
           or (j2.status = 'failed' and j2.attempts < 5)
           or (j2.status = 'printing' and j2.updated_at < now() - interval '2 minutes') -- agente caído
        order by j2.created_at
        limit greatest(1, least(p_limit, 20))
        for update skip locked)
    returning j.id, j.order_id, j.is_reprint
  )
  select c.id, c.is_reprint,
         jsonb_build_object(
           'serial',         o.serial,
           'channel',        o.channel,
           'table_number',   t.number,
           'table_label',    t.label,
           'customer_name',  o.customer_name,
           'payment_method', o.payment_method,
           'total_cents',    o.total_cents,
           'customer_note',  o.customer_note,
           'confirmed_at',   o.confirmed_at,
           'items', (select jsonb_agg(jsonb_build_object(
                        'product_name', i.product_name, 'quantity', i.quantity,
                        'unit_price_cents', i.unit_price_cents, 'notes', i.notes)
                      order by i.created_at)
                     from public.order_items i where i.order_id = o.id))
  from claimed c
  join public.orders o on o.id = c.order_id
  left join public.tables t on t.id = o.table_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Informes: customer_name al final de report_orders (no rompe a nadie)
-- ---------------------------------------------------------------------------
create or replace view public.report_orders
with (security_invoker = true) as
select
  o.id                                                     as order_id,
  o.serial,
  o.service_date,
  o.daily_number,
  t.number                                                 as table_number,
  o.status,
  o.payment_method,
  o.total_cents,
  round(o.total_cents / (1 + o.vat_rate / 100))::int       as net_cents,
  o.total_cents - round(o.total_cents / (1 + o.vat_rate / 100))::int as vat_cents,
  o.vat_rate,
  (select coalesce(sum(i.quantity), 0)::int from public.order_items i where i.order_id = o.id) as items_count,
  o.created_at,
  o.confirmed_at,
  o.ready_at,
  o.served_at,
  o.cancelled_at,
  o.cancel_reason,
  sp.full_name                                             as confirmed_by_name,
  o.channel,
  (o.created_by is not null)                               as from_till,
  o.customer_name
from public.orders o
left join public.tables t on t.id = o.table_id
left join public.staff_profiles sp on sp.user_id = o.confirmed_by
where o.serial is not null;
