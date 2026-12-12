-- =============================================================================
-- Informes por comanda / día / mes / año (fuente de los PDF descargables)
-- security_invoker = true -> las vistas respetan el RLS de quien consulta
-- (sólo personal). Ventas = pedidos confirmed, ready o served.
-- Las comandas anuladas después de cobrarse se cuentan aparte.
-- =============================================================================

-- Por comanda
create view public.report_orders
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
  sp.full_name                                             as confirmed_by_name
from public.orders o
join public.tables t on t.id = o.table_id
left join public.staff_profiles sp on sp.user_id = o.confirmed_by
where o.serial is not null;           -- sólo comandas numeradas (cobradas)

-- Por día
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
  max(r.daily_number)                                                                      as last_number
from public.report_orders r
group by r.service_date;

-- Por mes (month = primer día del mes)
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
  sum(d.cancelled_cents)::bigint            as cancelled_cents
from public.report_daily d
group by 1;

-- Por año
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
  sum(m.cancelled_cents)::bigint            as cancelled_cents
from public.report_monthly m
group by 1;

-- Productos vendidos por día (ranking, apartado de cada informe)
create view public.report_product_sales_daily
with (security_invoker = true) as
select
  o.service_date,
  i.product_id,
  i.product_name,
  sum(i.quantity)::int              as quantity,
  sum(i.line_total_cents)::bigint   as total_cents
from public.order_items i
join public.orders o on o.id = i.order_id
where o.status in ('confirmed', 'ready', 'served')
group by o.service_date, i.product_id, i.product_name;

revoke all on public.report_orders, public.report_daily, public.report_monthly,
              public.report_yearly, public.report_product_sales_daily from anon, authenticated;
grant select on public.report_orders, public.report_daily, public.report_monthly,
                public.report_yearly, public.report_product_sales_daily to authenticated;
