-- =============================================================================
-- Pedidos desde la caja (2/2)
-- El personal de caja forma la comanda en la pantalla TPV para quien no usa el
-- móvil (en barra, para llevar o sentado en una mesa) y la cobra en el acto:
-- efectivo o datáfono. Al confirmar, la
-- comanda recibe su número dd/mm/aaaa/n, se encola para imprimir y entra en los
-- informes como cualquier otra.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Pedidos sin mesa
-- ---------------------------------------------------------------------------
alter table public.orders
  add column channel public.order_channel not null default 'table';
alter table public.orders
  alter column table_id drop not null;
alter table public.orders
  add constraint orders_channel_table_chk check ((channel = 'table') = (table_id is not null));

create index orders_channel_idx on public.orders (channel, service_date);

-- Quién la creó desde la caja (null = la pidió el comensal desde su móvil).
alter table public.orders
  add column created_by uuid references auth.users (id);

-- Efectivo en caja: importe que entrega el cliente (para el cambio). Opcional.
alter table public.payments
  add column tendered_cents integer check (tendered_cents is null or tendered_cents >= 0);

-- ---------------------------------------------------------------------------
-- CAJA: crear y cobrar en el acto una comanda.
--   p_channel        'bar' | 'takeaway' | 'table' (con p_table_id: sale como "Mesa N")
--   p_payment_method 'cash' | 'terminal'
--   p_items          [{"product_id": "<uuid>", "quantity": 2, "notes": "sin hielo"}, ...]
--   p_tendered_cents sólo efectivo, opcional: lo que entrega el cliente (>= total)
-- Precios calculados en servidor. Sólo personal (cualquier rol activo).
-- No depende de "Pedidos abiertos" (ese interruptor es para las mesas).
-- Devuelve el pedido ya confirmado (con número de serie).
-- ---------------------------------------------------------------------------
create or replace function public.create_counter_order(
  p_channel         public.order_channel,
  p_payment_method  public.payment_method,
  p_items           jsonb,
  p_customer_note   text default null,
  p_tendered_cents  integer default null,
  p_table_id        uuid    default null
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

  insert into public.orders (table_id, channel, payment_method, vat_rate, customer_note, created_by)
  values (p_table_id, p_channel, p_payment_method, v_settings.vat_rate, nullif(trim(left(p_customer_note, 500)), ''), auth.uid())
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

revoke all on function public.create_counter_order(public.order_channel, public.payment_method, jsonb, text, integer, uuid) from public, anon;
grant execute on function public.create_counter_order(public.order_channel, public.payment_method, jsonb, text, integer, uuid) to authenticated;

-- Defensa extra: el comensal (create_order) sólo puede pedir con efectivo o
-- tarjeta online; el datáfono es cosa del personal. Y sin mesa no hay Stripe.
create or replace function public.tg_orders_table_methods()
returns trigger
language plpgsql
as $$
begin
  if new.payment_method = 'terminal' and not public.is_staff() then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = 'P0001';
  end if;
  if new.channel <> 'table' and new.payment_method = 'card' then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger orders_table_methods before insert on public.orders
  for each row execute function public.tg_orders_table_methods();

-- ---------------------------------------------------------------------------
-- Impresión: la comanda dice MESA n, BARRA o PARA LLEVAR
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
-- Informes: método (efectivo / datáfono / tarjeta online) y origen
-- (mesa / barra / para llevar). Se recrean las vistas: las columnas nuevas
-- van al final para no romper a quien ya las consulta.
-- ---------------------------------------------------------------------------
drop view public.report_yearly;
drop view public.report_monthly;
drop view public.report_daily;
drop view public.report_orders;

create view public.report_orders
with (security_invoker = true) as
select
  o.id                                                     as order_id,
  o.serial,
  o.service_date,
  o.daily_number,
  t.number                                                 as table_number,   -- null en barra / para llevar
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
  (o.created_by is not null)                               as from_till
from public.orders o
left join public.tables t on t.id = o.table_id
left join public.staff_profiles sp on sp.user_id = o.confirmed_by
where o.serial is not null;

create view public.report_daily
with (security_invoker = true) as
select
  r.service_date,
  count(*) filter (where r.status <> 'cancelled')::int                                     as orders_count,
  coalesce(sum(r.total_cents) filter (where r.status <> 'cancelled'), 0)::bigint           as total_cents,
  coalesce(sum(r.net_cents)   filter (where r.status <> 'cancelled'), 0)::bigint           as net_cents,
  coalesce(sum(r.vat_cents)   filter (where r.status <> 'cancelled'), 0)::bigint           as vat_cents,
  coalesce(sum(r.total_cents) filter (where r.status <> 'cancelled' and r.payment_method = 'cash'), 0)::bigint as cash_cents,
  coalesce(sum(r.total_cents) filter (where r.status <> 'cancelled' and r.payment_method = 'card'), 0)::bigint as card_cents,
  coalesce(round(avg(r.total_cents) filter (where r.status <> 'cancelled')), 0)::int       as avg_ticket_cents,
  count(*) filter (where r.status = 'cancelled')::int                                      as cancelled_count,
  coalesce(sum(r.total_cents) filter (where r.status = 'cancelled'), 0)::bigint            as cancelled_cents,
  min(r.daily_number)                                                                      as first_number,
  max(r.daily_number)                                                                      as last_number,
  coalesce(sum(r.total_cents) filter (where r.status <> 'cancelled' and r.payment_method = 'terminal'), 0)::bigint as terminal_cents,
  coalesce(sum(r.total_cents) filter (where r.status <> 'cancelled' and r.channel = 'table'), 0)::bigint    as table_cents,
  coalesce(sum(r.total_cents) filter (where r.status <> 'cancelled' and r.channel = 'bar'), 0)::bigint      as bar_cents,
  coalesce(sum(r.total_cents) filter (where r.status <> 'cancelled' and r.channel = 'takeaway'), 0)::bigint as takeaway_cents
from public.report_orders r
group by r.service_date;

create view public.report_monthly
with (security_invoker = true) as
select
  date_trunc('month', d.service_date)::date as month,
  count(*)::int                             as days_with_sales,
  sum(d.orders_count)::int                  as orders_count,
  sum(d.total_cents)::bigint                as total_cents,
  sum(d.net_cents)::bigint                  as net_cents,
  sum(d.vat_cents)::bigint                  as vat_cents,
  sum(d.cash_cents)::bigint                 as cash_cents,
  sum(d.card_cents)::bigint                 as card_cents,
  case when sum(d.orders_count) > 0
       then round(sum(d.total_cents)::numeric / sum(d.orders_count))::int else 0 end as avg_ticket_cents,
  sum(d.cancelled_count)::int               as cancelled_count,
  sum(d.cancelled_cents)::bigint            as cancelled_cents,
  sum(d.terminal_cents)::bigint             as terminal_cents,
  sum(d.table_cents)::bigint                as table_cents,
  sum(d.bar_cents)::bigint                  as bar_cents,
  sum(d.takeaway_cents)::bigint             as takeaway_cents
from public.report_daily d
group by 1;

create view public.report_yearly
with (security_invoker = true) as
select
  extract(year from m.month)::int           as year,
  count(*)::int                             as months_with_sales,
  sum(m.orders_count)::int                  as orders_count,
  sum(m.total_cents)::bigint                as total_cents,
  sum(m.net_cents)::bigint                  as net_cents,
  sum(m.vat_cents)::bigint                  as vat_cents,
  sum(m.cash_cents)::bigint                 as cash_cents,
  sum(m.card_cents)::bigint                 as card_cents,
  case when sum(m.orders_count) > 0
       then round(sum(m.total_cents)::numeric / sum(m.orders_count))::int else 0 end as avg_ticket_cents,
  sum(m.cancelled_count)::int               as cancelled_count,
  sum(m.cancelled_cents)::bigint            as cancelled_cents,
  sum(m.terminal_cents)::bigint             as terminal_cents,
  sum(m.table_cents)::bigint                as table_cents,
  sum(m.bar_cents)::bigint                  as bar_cents,
  sum(m.takeaway_cents)::bigint             as takeaway_cents
from public.report_monthly m
group by 1;

revoke all on public.report_orders, public.report_daily, public.report_monthly,
              public.report_yearly from anon, authenticated;
grant select on public.report_orders, public.report_daily, public.report_monthly,
                public.report_yearly to authenticated;
