-- =============================================================================
-- Lógica de negocio en la base de datos (RPC de Supabase: supabase.rpc('nombre', {...}))
--
-- Regla de oro: los comensales (rol anon) NO escriben en tablas directamente.
-- Sólo pueden llamar a create_order / get_table / get_order_status, que validan
-- el token de mesa y calculan los precios en el servidor.
-- Todas las funciones SECURITY DEFINER fijan search_path = '' (buena práctica Supabase).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Roles del personal
-- ---------------------------------------------------------------------------
create or replace function public.current_staff_role()
returns public.staff_role
language sql
stable
security definer
set search_path = ''
as $$
  select sp.role
  from public.staff_profiles sp
  where sp.user_id = auth.uid() and sp.active;
$$;

create or replace function public.has_role(variadic p_roles public.staff_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_staff_role() = any (p_roles), false);
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_staff_role() is not null;
$$;

-- ---------------------------------------------------------------------------
-- Día de servicio "ahora" según zona horaria y hora de corte del local
-- ---------------------------------------------------------------------------
create or replace function public.current_service_date()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select ((now() at time zone s.timezone) - make_interval(hours => s.day_cutoff_hour))::date
  from public.restaurant_settings s;
$$;

-- ---------------------------------------------------------------------------
-- Siguiente número del día. Atómico: el UPSERT bloquea la fila del día, así
-- dos cobros simultáneos nunca reciben el mismo número. Además orders tiene
-- unique(service_date, daily_number) y unique(serial) como red de seguridad.
-- ---------------------------------------------------------------------------
create or replace function public.next_daily_number(p_date date)
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.daily_counters as c (service_date, last_number)
  values (p_date, 1)
  on conflict (service_date) do update set last_number = c.last_number + 1
  returning c.last_number;
$$;

create or replace function public.format_serial(p_date date, p_number integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select lpad(extract(day from p_date)::int::text, 2, '0') || '/' ||
         lpad(extract(month from p_date)::int::text, 2, '0') || '/' ||
         extract(year from p_date)::int::text || '/' || p_number::text;
$$;

-- ---------------------------------------------------------------------------
-- COMENSAL: datos públicos de la mesa a partir del token del QR/NFC
-- ---------------------------------------------------------------------------
create or replace function public.get_table(p_token text)
returns table (table_id uuid, number integer, label text, ordering_enabled boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.number, t.label, s.ordering_enabled
  from public.tables t
  cross join public.restaurant_settings s
  where t.token = p_token and t.active;
$$;

-- ---------------------------------------------------------------------------
-- COMENSAL: crear pedido
--   p_items = [{"product_id": "<uuid>", "quantity": 2, "notes": "sin cebolla"}, ...]
-- Devuelve el id del pedido (guardarlo en el móvil para consultar su estado)
-- y el total calculado en servidor.
-- ---------------------------------------------------------------------------
create or replace function public.create_order(
  p_table_token     text,
  p_payment_method  public.payment_method,
  p_items           jsonb,
  p_customer_note   text default null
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

  insert into public.orders (table_id, payment_method, vat_rate, customer_note)
  values (v_table.id, p_payment_method, v_settings.vat_rate, nullif(trim(p_customer_note), ''))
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

-- ---------------------------------------------------------------------------
-- COMENSAL: consultar el estado de su pedido (polling desde el móvil)
-- Exige el token de la mesa además del id, para que no se pueda curiosear.
-- ---------------------------------------------------------------------------
create or replace function public.get_order_status(p_order_id uuid, p_table_token text)
returns table (
  order_id uuid, status public.order_status, serial text,
  payment_method public.payment_method, total_cents integer, created_at timestamptz,
  items jsonb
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
                   from public.order_items i where i.order_id = o.id), '[]'::jsonb)
  from public.orders o
  join public.tables t on t.id = o.table_id
  where o.id = p_order_id and t.token = p_table_token;
$$;

-- ---------------------------------------------------------------------------
-- INTERNA: confirmar pedido pagado -> asigna serie + encola impresión.
-- Idempotente: si ya estaba confirmado, no hace nada (los webhooks se repiten).
-- ---------------------------------------------------------------------------
create or replace function public._confirm_order(p_order_id uuid, p_confirmed_by uuid)
returns public.orders
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_order  public.orders%rowtype;
  v_date   date;
  v_number integer;
begin
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_order.status <> 'pending' then
    if v_order.status = 'cancelled' then
      raise exception 'ORDER_CANCELLED' using errcode = 'P0001';
    end if;
    return v_order;   -- ya confirmado: idempotente
  end if;

  v_date   := public.current_service_date();
  v_number := public.next_daily_number(v_date);

  update public.orders o
     set status       = 'confirmed',
         service_date = v_date,
         daily_number = v_number,
         serial       = public.format_serial(v_date, v_number),
         confirmed_at = now(),
         confirmed_by = p_confirmed_by
   where o.id = p_order_id
  returning * into v_order;

  insert into public.print_jobs (order_id) values (p_order_id);

  return v_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- CAJA: el cajero confirma que ha cobrado un pedido en efectivo
-- ---------------------------------------------------------------------------
create or replace function public.confirm_cash_payment(p_order_id uuid)
returns public.orders
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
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
    return v_order;
  end if;

  insert into public.payments (order_id, method, status, amount_cents, received_by)
  values (p_order_id, 'cash', 'succeeded', v_order.total_cents, auth.uid());

  return public._confirm_order(p_order_id, auth.uid());
end;
$$;

-- ---------------------------------------------------------------------------
-- BACKEND (Edge Function, service_role): registrar el PaymentIntent de Stripe
-- creado para un pedido con tarjeta. Devuelve el importe que hay que cobrar.
-- ---------------------------------------------------------------------------
create or replace function public.register_card_payment(p_order_id uuid, p_provider_ref text)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found or v_order.payment_method <> 'card' or v_order.status <> 'pending' then
    raise exception 'ORDER_NOT_PAYABLE' using errcode = 'P0001';
  end if;

  insert into public.payments (order_id, method, status, amount_cents, provider, provider_ref)
  values (p_order_id, 'card', 'pending', v_order.total_cents, 'stripe', p_provider_ref)
  on conflict (provider_ref) do nothing;

  return v_order.total_cents;
end;
$$;

-- ---------------------------------------------------------------------------
-- BACKEND (webhook Stripe payment_intent.succeeded, service_role)
-- ---------------------------------------------------------------------------
create or replace function public.confirm_card_payment(p_provider_ref text, p_amount_cents integer, p_raw jsonb default null)
returns public.orders
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
begin
  select * into v_payment from public.payments p where p.provider_ref = p_provider_ref for update;
  if not found then
    raise exception 'PAYMENT_NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_amount_cents <> v_payment.amount_cents then
    raise exception 'AMOUNT_MISMATCH' using errcode = 'P0001';
  end if;

  update public.payments p
     set status = 'succeeded', raw = coalesce(p_raw, p.raw)
   where p.id = v_payment.id and p.status <> 'succeeded';

  return public._confirm_order(v_payment.order_id, null);
end;
$$;

-- ---------------------------------------------------------------------------
-- BACKEND (webhook Stripe payment_intent.payment_failed, service_role)
-- El pedido sigue 'pending' para que el comensal pueda reintentar el pago.
-- ---------------------------------------------------------------------------
create or replace function public.fail_card_payment(p_provider_ref text, p_raw jsonb default null)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.payments p
     set status = 'failed', raw = coalesce(p_raw, p.raw)
   where p.provider_ref = p_provider_ref and p.status = 'pending';
$$;

-- ---------------------------------------------------------------------------
-- CAJA: avanzar estado (cocina avisó -> ready; llevado a mesa -> served)
-- ---------------------------------------------------------------------------
create or replace function public.set_order_status(p_order_id uuid, p_status public.order_status)
returns public.orders
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  if not public.is_staff() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_status not in ('ready', 'served') then
    raise exception 'INVALID_TRANSITION' using errcode = 'P0001',
      hint = 'Usa confirm_cash_payment para confirmar y cancel_order para anular';
  end if;

  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;
  if not ( (v_order.status = 'confirmed' and p_status in ('ready', 'served'))
        or (v_order.status = 'ready'     and p_status = 'served') ) then
    raise exception 'INVALID_TRANSITION' using errcode = 'P0001';
  end if;

  update public.orders o
     set status    = p_status,
         ready_at  = case when p_status = 'ready'  then now() else o.ready_at end,
         served_at = case when p_status = 'served' then now() else o.served_at end
   where o.id = p_order_id
  returning * into v_order;
  return v_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- CAJA: anular pedido.
--   cashier       -> sólo pedidos 'pending' (p. ej. el cliente se fue sin pagar)
--   owner / admin -> también pedidos ya confirmados (el número de serie se
--                    conserva y queda como anulado; un reembolso de tarjeta se
--                    hace aparte en Stripe)
-- ---------------------------------------------------------------------------
create or replace function public.cancel_order(p_order_id uuid, p_reason text default null)
returns public.orders
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  if not public.is_staff() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_order.status = 'cancelled' then
    return v_order;
  end if;
  if v_order.status <> 'pending' and not public.has_role('owner', 'admin') then
    raise exception 'FORBIDDEN' using errcode = '42501', hint = 'Sólo dueño/admin anula pedidos ya cobrados';
  end if;

  update public.orders o
     set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(),
         cancel_reason = nullif(trim(p_reason), '')
   where o.id = p_order_id
  returning * into v_order;
  return v_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- CAJA: reimprimir una comanda
-- ---------------------------------------------------------------------------
create or replace function public.request_reprint(p_order_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_staff() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.orders o where o.id = p_order_id and o.serial is not null) then
    raise exception 'ORDER_NOT_CONFIRMED' using errcode = 'P0001';
  end if;
  insert into public.print_jobs (order_id, is_reprint, requested_by)
  values (p_order_id, true, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- AGENTE DE IMPRESIÓN (PC de caja, logueado como usuario de personal):
-- reclama trabajos pendientes de forma atómica (SKIP LOCKED: aunque haya dos
-- agentes, cada comanda se imprime una vez) y devuelve todo lo necesario
-- para imprimir el ticket.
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
           'table_number',   t.number,
           'table_label',    t.label,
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
  join public.tables t on t.id = o.table_id;
end;
$$;

create or replace function public.complete_print_job(p_job_id uuid, p_ok boolean, p_error text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update public.print_jobs j
     set status     = case when p_ok then 'printed'::public.print_status else 'failed'::public.print_status end,
         printed_at = case when p_ok then now() else j.printed_at end,
         last_error = case when p_ok then null else left(p_error, 500) end
   where j.id = p_job_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- MANTENIMIENTO: anular pedidos con tarjeta que nunca se pagaron.
-- Programar con pg_cron (incluido en Supabase free), p. ej. cada 10 min:
--   select cron.schedule('expire-card-orders', '*/10 * * * *', 'select public.expire_stale_card_orders()');
-- ---------------------------------------------------------------------------
create or replace function public.expire_stale_card_orders()
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with expired as (
    update public.orders o
       set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Pago con tarjeta no completado'
      from public.restaurant_settings s
     where o.status = 'pending' and o.payment_method = 'card'
       and o.created_at < now() - make_interval(mins => s.card_order_ttl_minutes)
    returning o.id
  )
  select count(*)::int from expired;
$$;
