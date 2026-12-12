-- =============================================================================
-- Seguridad: Row Level Security + permisos de ejecución de funciones
--
--  anon (comensal, sin login) : lee la carta activa y settings públicos.
--                               Pedidos SÓLO vía create_order/get_order_status.
--  authenticated + staff      : cashier / owner / admin según tabla.
--  service_role               : Edge Functions (Stripe). Se salta RLS.
-- =============================================================================

alter table public.restaurant_settings enable row level security;
alter table public.staff_profiles      enable row level security;
alter table public.tables              enable row level security;
alter table public.categories          enable row level security;
alter table public.products            enable row level security;
alter table public.allergens           enable row level security;
alter table public.product_allergens   enable row level security;
alter table public.orders              enable row level security;
alter table public.order_items         enable row level security;
alter table public.payments            enable row level security;
alter table public.print_jobs          enable row level security;
alter table public.daily_counters      enable row level security;  -- sin políticas = sin acceso por API

-- ---------------------------------------------------------------------------
-- Configuración: lectura pública (nombre, si se aceptan pedidos); edita owner/admin
-- ---------------------------------------------------------------------------
create policy settings_read on public.restaurant_settings
  for select to anon, authenticated using (true);
create policy settings_write on public.restaurant_settings
  for update to authenticated
  using (public.has_role('owner', 'admin')) with check (public.has_role('owner', 'admin'));

-- ---------------------------------------------------------------------------
-- Personal
--   cada usuario ve su propio perfil; owner/admin ven todos
--   admin gestiona todo; owner sólo da de alta/edita cajeros
-- ---------------------------------------------------------------------------
create policy staff_read on public.staff_profiles
  for select to authenticated
  using (user_id = auth.uid() or public.has_role('owner', 'admin'));
create policy staff_admin_all on public.staff_profiles
  for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));
create policy staff_owner_insert on public.staff_profiles
  for insert to authenticated
  with check (public.has_role('owner') and role = 'cashier');
create policy staff_owner_update on public.staff_profiles
  for update to authenticated
  using (public.has_role('owner') and role = 'cashier')
  with check (public.has_role('owner') and role = 'cashier');

-- ---------------------------------------------------------------------------
-- Mesas: el comensal NO puede listarlas (los tokens son secretos); usa get_table()
-- ---------------------------------------------------------------------------
create policy tables_staff_read on public.tables
  for select to authenticated using (public.is_staff());
create policy tables_manage on public.tables
  for all to authenticated
  using (public.has_role('owner', 'admin')) with check (public.has_role('owner', 'admin'));

-- ---------------------------------------------------------------------------
-- Carta: pública si está activa; el personal ve también lo inactivo
--   cashier puede marcar "agotado" (available) -> ver set_product_available()
-- ---------------------------------------------------------------------------
create policy categories_public_read on public.categories
  for select to anon, authenticated using (active or public.is_staff());
create policy categories_manage on public.categories
  for all to authenticated
  using (public.has_role('owner', 'admin')) with check (public.has_role('owner', 'admin'));

create policy products_public_read on public.products
  for select to anon, authenticated
  using ( (active and exists (select 1 from public.categories c where c.id = category_id and c.active))
          or public.is_staff() );
create policy products_manage on public.products
  for all to authenticated
  using (public.has_role('owner', 'admin')) with check (public.has_role('owner', 'admin'));

create policy allergens_public_read on public.allergens
  for select to anon, authenticated using (true);

create policy product_allergens_public_read on public.product_allergens
  for select to anon, authenticated using (true);
create policy product_allergens_manage on public.product_allergens
  for all to authenticated
  using (public.has_role('owner', 'admin')) with check (public.has_role('owner', 'admin'));

-- ---------------------------------------------------------------------------
-- Pedidos, líneas, pagos, impresión: sólo lectura para el personal.
-- Todas las escrituras pasan por las funciones RPC (validan transiciones).
-- ---------------------------------------------------------------------------
create policy orders_staff_read on public.orders
  for select to authenticated using (public.is_staff());
create policy order_items_staff_read on public.order_items
  for select to authenticated using (public.is_staff());
create policy payments_staff_read on public.payments
  for select to authenticated using (public.is_staff());
create policy print_jobs_staff_read on public.print_jobs
  for select to authenticated using (public.is_staff());

-- ---------------------------------------------------------------------------
-- Cajero: marcar producto agotado / disponible sin tocar el resto de la carta
-- ---------------------------------------------------------------------------
create or replace function public.set_product_available(p_product_id uuid, p_available boolean)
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
  update public.products p set available = p_available where p.id = p_product_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos de tabla (Supabase concede todo a anon/authenticated por defecto;
-- lo dejamos explícito y mínimo)
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;

grant select on public.restaurant_settings, public.categories, public.products,
                public.allergens, public.product_allergens
  to anon, authenticated;

grant update on public.restaurant_settings to authenticated;
grant select, insert, update, delete on public.staff_profiles, public.tables,
                public.categories, public.products, public.product_allergens
  to authenticated;
grant select on public.orders, public.order_items, public.payments, public.print_jobs
  to authenticated;

-- ---------------------------------------------------------------------------
-- Permisos de funciones: nadie por defecto, luego lo justo
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

-- comensal
grant execute on function public.get_table(text)                                          to anon, authenticated;
grant execute on function public.create_order(text, public.payment_method, jsonb, text)   to anon, authenticated;
grant execute on function public.get_order_status(uuid, text)                             to anon, authenticated;

-- personal (cada función comprueba el rol por dentro)
-- helpers de rol: los usan las políticas RLS, así que también anon (para anon devuelven null/false)
grant execute on function public.current_staff_role()                                      to anon, authenticated;
grant execute on function public.has_role(public.staff_role[])                            to anon, authenticated;
grant execute on function public.is_staff()                                                to anon, authenticated;

grant execute on function public.current_service_date()                                    to authenticated;
grant execute on function public.confirm_cash_payment(uuid)                                to authenticated;
grant execute on function public.set_order_status(uuid, public.order_status)               to authenticated;
grant execute on function public.cancel_order(uuid, text)                                  to authenticated;
grant execute on function public.request_reprint(uuid)                                     to authenticated;
grant execute on function public.claim_print_jobs(integer)                                 to authenticated;
grant execute on function public.complete_print_job(uuid, boolean, text)                   to authenticated;
grant execute on function public.set_product_available(uuid, boolean)                      to authenticated;

-- backend (Edge Functions con service_role)
grant execute on function public.register_card_payment(uuid, text)                         to service_role;
grant execute on function public.confirm_card_payment(text, integer, jsonb)                to service_role;
grant execute on function public.fail_card_payment(text, jsonb)                            to service_role;
grant execute on function public.expire_stale_card_orders()                                to service_role;

-- Las funciones que se creen en el futuro tampoco serán ejecutables por defecto
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: la caja se suscribe a orders (nuevos pedidos en efectivo, pagos
-- con tarjeta confirmados) y el agente a print_jobs. RLS aplica a Realtime.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.orders, public.print_jobs;
  end if;
end;
$$;
