-- ============================================================================
-- INSTALACIÓN COMPLETA DE DON SIMÓN EN SUPABASE (proyecto NUEVO y vacío)
-- Supabase → SQL Editor → New query → pegar TODO este archivo → Run.
-- Ejecutar UNA sola vez. Generado por scripts/build-instalar-supabase.sh;
-- no editar a mano (editar las migraciones y volver a generarlo).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 20261212000100_schema.sql
-- ---------------------------------------------------------------------------
begin;
-- =============================================================================
-- Don Simón Camarero 4D · Esquema base
-- Un solo restaurante (single-tenant). Postgres 15+ (Supabase).
-- Importes SIEMPRE en céntimos de euro (integer) para evitar errores de redondeo.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type public.staff_role as enum ('admin', 'owner', 'cashier');

-- Ciclo de vida de un pedido:
--   pending   -> creado por el comensal, esperando pago (efectivo en caja o tarjeta)
--   confirmed -> pagado; tiene número de serie y su comanda está en cola de impresión
--   ready     -> cocina ha llamado al camarero (lo marca la caja)
--   served    -> entregado en mesa
--   cancelled -> anulado (por la caja, o pago con tarjeta fallido/caducado)
create type public.order_status as enum ('pending', 'confirmed', 'ready', 'served', 'cancelled');

create type public.payment_method as enum ('cash', 'card');   -- card = Google Pay / Apple Pay / tarjeta vía Stripe
create type public.payment_status as enum ('pending', 'succeeded', 'failed', 'refunded');
create type public.print_status   as enum ('pending', 'printing', 'printed', 'failed');

-- ---------------------------------------------------------------------------
-- Utilidad: updated_at automático
-- ---------------------------------------------------------------------------
create or replace function public.tg_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Configuración del restaurante (una sola fila)
-- ---------------------------------------------------------------------------
create table public.restaurant_settings (
  id                boolean primary key default true check (id),   -- fuerza fila única
  name              text        not null default 'Don Simón',
  timezone          text        not null default 'Europe/Madrid',
  currency          char(3)     not null default 'EUR',
  vat_rate          numeric(5,2) not null default 10.00 check (vat_rate >= 0),  -- IVA hostelería, precios con IVA incluido
  -- Hora a la que "cambia el día" para la numeración y los informes.
  -- 0 = medianoche. Si el local cierra a las 2:00 y quieres que esas comandas
  -- cuenten para el día anterior, pon 4 (por ejemplo).
  day_cutoff_hour   smallint    not null default 0 check (day_cutoff_hour between 0 and 12),
  ordering_enabled  boolean     not null default true,             -- interruptor para cerrar pedidos
  card_order_ttl_minutes smallint not null default 30,             -- pedidos con tarjeta sin pagar se anulan tras X min
  updated_at        timestamptz not null default now()
);
insert into public.restaurant_settings (id) values (true);

create trigger set_updated_at before update on public.restaurant_settings
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------------
-- Personal (perfiles enlazados a Supabase Auth)
-- ---------------------------------------------------------------------------
create table public.staff_profiles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  full_name   text        not null,
  role        public.staff_role not null,
  active      boolean     not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger set_updated_at before update on public.staff_profiles
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------------
-- Mesas. El QR y la pegatina NFC codifican la misma URL: https://<dominio>/m/<token>
-- Rotar el token (update ... set token = default) invalida el QR/NFC antiguo.
-- ---------------------------------------------------------------------------
create table public.tables (
  id          uuid primary key default gen_random_uuid(),
  number      integer     not null unique check (number > 0),
  label       text,                                                   -- "Terraza 3", opcional
  token       text        not null unique
                default encode(extensions.gen_random_bytes(12), 'hex'), -- 24 caracteres, no adivinable
  active      boolean     not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger set_updated_at before update on public.tables
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------------
-- Carta: categorías, productos, alérgenos (ES/EN)
-- ---------------------------------------------------------------------------
create table public.categories (
  id              uuid primary key default gen_random_uuid(),
  name_es         text     not null,
  name_en         text,
  description_es  text,
  description_en  text,
  sort_order      integer  not null default 0,
  active          boolean  not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create trigger set_updated_at before update on public.categories
  for each row execute function public.tg_set_updated_at();

create table public.products (
  id              uuid primary key default gen_random_uuid(),
  category_id     uuid     not null references public.categories (id) on delete restrict,
  name_es         text     not null,
  name_en         text,
  description_es  text,
  description_en  text,
  price_cents     integer  not null check (price_cents >= 0),     -- IVA incluido
  image_url       text,
  available       boolean  not null default true,    -- false = "agotado hoy" (se ve pero no se pide)
  active          boolean  not null default true,    -- false = oculto de la carta
  sort_order      integer  not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index products_category_idx on public.products (category_id, sort_order);

create trigger set_updated_at before update on public.products
  for each row execute function public.tg_set_updated_at();

-- Los 14 alérgenos de declaración obligatoria (Reglamento UE 1169/2011).
create table public.allergens (
  code     text primary key,
  name_es  text not null,
  name_en  text not null,
  sort_order smallint not null default 0
);

insert into public.allergens (code, name_es, name_en, sort_order) values
  ('gluten',      'Gluten',                       'Gluten',            1),
  ('crustaceans', 'Crustáceos',                   'Crustaceans',       2),
  ('eggs',        'Huevos',                       'Eggs',              3),
  ('fish',        'Pescado',                      'Fish',              4),
  ('peanuts',     'Cacahuetes',                   'Peanuts',           5),
  ('soy',         'Soja',                         'Soy',               6),
  ('milk',        'Lácteos',                      'Milk',              7),
  ('nuts',        'Frutos de cáscara',            'Tree nuts',         8),
  ('celery',      'Apio',                         'Celery',            9),
  ('mustard',     'Mostaza',                      'Mustard',          10),
  ('sesame',      'Sésamo',                       'Sesame',           11),
  ('sulphites',   'Dióxido de azufre y sulfitos', 'Sulphites',        12),
  ('lupin',       'Altramuces',                   'Lupin',            13),
  ('molluscs',    'Moluscos',                     'Molluscs',         14);

create table public.product_allergens (
  product_id    uuid not null references public.products (id) on delete cascade,
  allergen_code text not null references public.allergens (code) on delete restrict,
  primary key (product_id, allergen_code)
);

-- ---------------------------------------------------------------------------
-- Pedidos (comandas)
-- ---------------------------------------------------------------------------
create table public.orders (
  id              uuid primary key default gen_random_uuid(),
  table_id        uuid not null references public.tables (id) on delete restrict,
  status          public.order_status   not null default 'pending',
  payment_method  public.payment_method not null,

  -- Número de serie: se asigna al CONFIRMAR (pago hecho), así las comandas
  -- impresas son correlativas y sin huecos por pedidos abandonados.
  service_date    date,          -- día de servicio (zona horaria del local)
  daily_number    integer,       -- n del día: 1, 2, 3...
  serial          text unique,   -- 'dd/mm/yyyy/n', p. ej. '12/12/2026/7'

  total_cents     integer not null default 0 check (total_cents >= 0),  -- IVA incluido
  vat_rate        numeric(5,2) not null,                                -- IVA aplicado (copia de settings)
  customer_note   text check (char_length(customer_note) <= 500),

  created_at      timestamptz not null default now(),
  confirmed_at    timestamptz,
  confirmed_by    uuid references auth.users (id),  -- cajero que cobró en efectivo (null si tarjeta)
  ready_at        timestamptz,
  served_at       timestamptz,
  cancelled_at    timestamptz,
  cancelled_by    uuid references auth.users (id),
  cancel_reason   text,
  updated_at      timestamptz not null default now(),

  unique (service_date, daily_number),
  -- coherencia: un pedido confirmado (o posterior) tiene siempre serie
  check ( (status in ('pending','cancelled')) or (serial is not null and service_date is not null and daily_number is not null) )
);

create index orders_status_idx       on public.orders (status, created_at);
create index orders_service_date_idx on public.orders (service_date);
create index orders_table_idx        on public.orders (table_id, created_at desc);

create trigger set_updated_at before update on public.orders
  for each row execute function public.tg_set_updated_at();

create table public.order_items (
  id                uuid primary key default gen_random_uuid(),
  order_id          uuid    not null references public.orders (id) on delete cascade,
  product_id        uuid    references public.products (id) on delete set null,
  -- copia del producto en el momento del pedido (la carta puede cambiar después)
  product_name      text    not null,
  unit_price_cents  integer not null check (unit_price_cents >= 0),
  quantity          integer not null check (quantity between 1 and 50),
  line_total_cents  integer generated always as (unit_price_cents * quantity) stored,
  notes             text check (char_length(notes) <= 200),   -- "sin cebolla"
  created_at        timestamptz not null default now()
);

create index order_items_order_idx   on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);

-- ---------------------------------------------------------------------------
-- Pagos
-- ---------------------------------------------------------------------------
create table public.payments (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders (id) on delete restrict,
  method        public.payment_method not null,
  status        public.payment_status not null default 'pending',
  amount_cents  integer not null check (amount_cents >= 0),
  provider      text,                 -- 'stripe' para tarjeta, null para efectivo
  provider_ref  text unique,          -- id del PaymentIntent de Stripe
  received_by   uuid references auth.users (id),  -- cajero (efectivo)
  raw           jsonb,                -- payload del webhook, para auditoría
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index payments_order_idx on public.payments (order_id);
-- Un pedido sólo puede tener UN pago con éxito.
create unique index payments_one_success_per_order on public.payments (order_id) where status = 'succeeded';

create trigger set_updated_at before update on public.payments
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------------
-- Cola de impresión de comandas (la consume el agente de impresión de la caja)
-- ---------------------------------------------------------------------------
create table public.print_jobs (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders (id) on delete cascade,
  status       public.print_status not null default 'pending',
  attempts     smallint not null default 0,
  last_error   text,
  is_reprint   boolean not null default false,
  requested_by uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  printed_at   timestamptz,
  updated_at   timestamptz not null default now()
);

create index print_jobs_pending_idx on public.print_jobs (created_at) where status in ('pending', 'failed');

create trigger set_updated_at before update on public.print_jobs
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------------
-- Contador diario para la numeración (uso interno, sin acceso desde la API)
-- ---------------------------------------------------------------------------
create table public.daily_counters (
  service_date date primary key,
  last_number  integer not null
);

commit;

-- ---------------------------------------------------------------------------
-- 20261212000200_functions.sql
-- ---------------------------------------------------------------------------
begin;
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

commit;

-- ---------------------------------------------------------------------------
-- 20261212000300_rls.sql
-- ---------------------------------------------------------------------------
begin;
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

commit;

-- ---------------------------------------------------------------------------
-- 20261212000400_reports.sql
-- ---------------------------------------------------------------------------
begin;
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

commit;

-- ---------------------------------------------------------------------------
-- 20261213000100_staff_access.sql
-- ---------------------------------------------------------------------------
begin;
-- =============================================================================
-- Acceso del personal SIN correo
--
--   · Administrador (nosotros): entra con su clave.
--   · Dueño: entra con su clave.
--   · Camarero/caja: elige su nombre en una lista y confirma con su PIN.
--
-- Por detrás seguimos usando Supabase Auth (RLS sigue funcionando con
-- auth.uid()), pero los usuarios de Auth son "sintéticos": email interno que
-- nadie ve ni escribe y contraseña aleatoria que nadie conoce. La única
-- forma de entrar es la ruta /api/acceso de la web, que comprueba la clave
-- aquí (verify_staff_secret, sólo service_role) y luego abre la sesión.
--
-- Claves y PIN se guardan con bcrypt (pgcrypto). Contra fuerza bruta hay
-- bloqueo progresivo por objetivo (cada camarero, y el rol admin/dueño).
-- =============================================================================

create table public.staff_secrets (
  user_id     uuid primary key references public.staff_profiles (user_id) on delete cascade,
  secret_hash text        not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

create table public.login_attempts (
  key             text primary key,           -- 'role:admin', 'role:owner' o 'staff:<uuid>'
  failures        integer     not null default 0,
  locked_until    timestamptz,
  last_failure_at timestamptz
);

alter table public.staff_secrets  enable row level security;
alter table public.login_attempts enable row level security;
-- Sin políticas: ni anon ni authenticated pueden leerlas. Sólo las funciones de abajo.
revoke all on public.staff_secrets, public.login_attempts from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Reglas de formato
--   camarero: PIN de 4 a 8 cifras
--   dueño / admin: clave de 6 caracteres o más
-- ---------------------------------------------------------------------------
create or replace function public.check_secret_format(p_role public.staff_role, p_secret text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_role = 'cashier' then
    if p_secret is null or p_secret !~ '^[0-9]{4,8}$' then
      raise exception 'El PIN debe tener entre 4 y 8 cifras' using errcode = '22023';
    end if;
  elsif p_secret is null or length(p_secret) < 6 or length(p_secret) > 72 then
    raise exception 'La clave debe tener al menos 6 caracteres' using errcode = '22023';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Guardar / cambiar la clave o PIN de alguien.
--   admin  → la de cualquiera
--   dueño  → la suya y la de los camareros
--   camarero → ninguna (se la gestiona el dueño)
-- Los PIN de camarero son únicos entre camareros activos.
-- La usa el panel (authenticated) y la ruta de alta (service_role).
-- ---------------------------------------------------------------------------
create or replace function public.set_staff_secret(p_user_id uuid, p_secret text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_target  public.staff_profiles;
  v_me      public.staff_role := public.current_staff_role();
  -- service_role (ruta /api/staff) o el SQL editor de Supabase (postgres sin SET ROLE).
  -- Ojo: dentro de SECURITY DEFINER current_user es el dueño de la función; miramos el rol de la sesión.
  v_service boolean := current_setting('role', true) = 'service_role'
                       or (session_user = 'postgres' and coalesce(current_setting('role', true), 'none') = 'none');
begin
  select * into v_target from public.staff_profiles where user_id = p_user_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  if not v_service then
    if v_me is null or v_me = 'cashier'
       or (v_me = 'owner' and v_target.role <> 'cashier' and p_user_id <> auth.uid()) then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
  end if;

  perform public.check_secret_format(v_target.role, p_secret);

  if v_target.role = 'cashier' and exists (
    select 1
    from public.staff_secrets s
    join public.staff_profiles sp on sp.user_id = s.user_id
    where sp.role = 'cashier' and sp.active and s.user_id <> p_user_id
      and s.secret_hash = extensions.crypt(p_secret, s.secret_hash)
  ) then
    raise exception 'Ese PIN ya lo usa otro camarero' using errcode = '23505';
  end if;

  insert into public.staff_secrets (user_id, secret_hash, updated_at, updated_by)
  values (p_user_id, extensions.crypt(p_secret, extensions.gen_salt('bf', 10)), now(), auth.uid())
  on conflict (user_id) do update
    set secret_hash = excluded.secret_hash, updated_at = now(), updated_by = excluded.updated_by;

  -- Clave nueva: se levanta el bloqueo de ese objetivo
  delete from public.login_attempts
  where key in ('staff:' || p_user_id::text, 'role:' || v_target.role::text);
end;
$$;

-- ---------------------------------------------------------------------------
-- Comprobar una clave. SÓLO service_role (ruta /api/acceso).
--   p_kind = 'admin' | 'owner'   → se compara con todas las cuentas activas de ese rol
--   p_kind = 'cashier' + p_user_id → se compara con el PIN de ese camarero
-- Devuelve user_id si es correcta; si no, user_id nulo y, si hay bloqueo,
-- los segundos que faltan.
--
-- Bloqueo: los 5 primeros fallos seguidos son libres; desde el 5º cada fallo
-- bloquea 30 s, 1 min, 2 min, 4 min… hasta 1 hora. Un PIN de 4 cifras
-- (10.000 combinaciones) queda así fuera del alcance de la fuerza bruta.
-- Un acierto pone el contador a cero.
-- ---------------------------------------------------------------------------
create or replace function public.verify_staff_secret(p_kind text, p_user_id uuid, p_secret text)
returns table (user_id uuid, locked_seconds integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_key   text;
  v_att   public.login_attempts;
  v_match uuid;
  v_lock  interval;
begin
  if p_kind in ('admin', 'owner') then
    v_key := 'role:' || p_kind;
  elsif p_kind = 'cashier' and p_user_id is not null then
    v_key := 'staff:' || p_user_id::text;
  else
    raise exception 'BAD_REQUEST' using errcode = '22023';
  end if;

  insert into public.login_attempts (key) values (v_key) on conflict (key) do nothing;
  select * into v_att from public.login_attempts a where a.key = v_key for update;

  if v_att.locked_until is not null and v_att.locked_until > now() then
    return query select null::uuid, ceil(extract(epoch from v_att.locked_until - now()))::integer;
    return;
  end if;

  if p_secret is not null and length(p_secret) between 1 and 72 then
    select s.user_id into v_match
    from public.staff_secrets s
    join public.staff_profiles sp on sp.user_id = s.user_id
    where sp.active
      and sp.role = p_kind::public.staff_role
      and (p_kind <> 'cashier' or sp.user_id = p_user_id)
      and s.secret_hash = extensions.crypt(p_secret, s.secret_hash)
    limit 1;
  end if;

  if v_match is not null then
    update public.login_attempts a set failures = 0, locked_until = null where a.key = v_key;
    return query select v_match, 0;
    return;
  end if;

  v_lock := case when v_att.failures + 1 >= 5
                 then least(interval '30 seconds' * power(2, v_att.failures + 1 - 5), interval '1 hour')
            end;
  update public.login_attempts a
    set failures = a.failures + 1,
        last_failure_at = now(),
        locked_until = case when v_lock is null then null else now() + v_lock end
    where a.key = v_key;
  return query select null::uuid, coalesce(ceil(extract(epoch from v_lock))::integer, 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- Lista de camareros para la pantalla de acceso (sólo nombre; los que tienen PIN).
-- La puede ver cualquiera que abra /login: no muestra nada más que el nombre.
-- ---------------------------------------------------------------------------
create or replace function public.list_login_staff()
returns table (user_id uuid, full_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select sp.user_id, sp.full_name
  from public.staff_profiles sp
  join public.staff_secrets s on s.user_id = sp.user_id
  where sp.active and sp.role = 'cashier'
  order by sp.full_name;
$$;

-- ¿Quién tiene clave puesta? (para el panel de personal)
create or replace function public.staff_with_secret()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.user_id from public.staff_secrets s where public.has_role('owner', 'admin');
$$;

-- ¿Hay ya algún administrador? (la ruta de acceso lo usa para el primer arranque)
create or replace function public.admin_exists()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.staff_profiles where role = 'admin');
$$;

revoke execute on function public.check_secret_format(public.staff_role, text) from public, anon, authenticated;
revoke execute on function public.set_staff_secret(uuid, text)                  from public, anon, authenticated;
revoke execute on function public.verify_staff_secret(text, uuid, text)         from public, anon, authenticated;
revoke execute on function public.list_login_staff()                           from public, anon, authenticated;
revoke execute on function public.staff_with_secret()                          from public, anon, authenticated;
revoke execute on function public.admin_exists()                               from public, anon, authenticated;

grant execute on function public.set_staff_secret(uuid, text)          to authenticated, service_role;
grant execute on function public.list_login_staff()                    to anon, authenticated, service_role;
grant execute on function public.staff_with_secret()                   to authenticated;
grant execute on function public.verify_staff_secret(text, uuid, text) to service_role;
grant execute on function public.admin_exists()                        to service_role;
grant all on public.staff_secrets, public.login_attempts               to service_role;

commit;

-- ---------------------------------------------------------------------------
-- 20261213000200_terminal_payment.sql
-- ---------------------------------------------------------------------------
begin;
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

commit;

-- ---------------------------------------------------------------------------
-- 20261213000300_counter_sales.sql
-- ---------------------------------------------------------------------------
begin;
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

commit;

-- ---------------------------------------------------------------------------
-- 20261213000400_customer_name.sql
-- ---------------------------------------------------------------------------
begin;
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

commit;

-- ---------------------------------------------------------------------------
-- 20261215000100_service_role_grants.sql
-- ---------------------------------------------------------------------------
begin;
-- Permisos explícitos para service_role (servidor: /api/acceso, /api/staff, webhooks).
-- Los proyectos de Supabase nuevos (finales de 2026) ya no dan por defecto permisos de
-- tabla a service_role, y sin esto el acceso del personal falla con
-- «permission denied for table staff_profiles». service_role ignora RLS, pero necesita
-- los GRANT de Postgres igual que cualquier otro rol.
grant usage on schema public to service_role;
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

commit;

-- ---------------------------------------------------------------------------
-- 20261215000200_customer_name_optional.sql
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 20261216000100_storage_menu.sql
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 20261216000200_cron_expire_card_orders.sql
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- Carta real (seed-carta-don-simon.sql)
-- ---------------------------------------------------------------------------
begin;
-- Carta real de Don Simón para Supabase (producción o local).
-- Generada desde la carta NFC (repo nfc-card-byte8/Don-Simon-): 17 categorías, 121 productos.
-- Uso: SQL Editor de Supabase → pegar y ejecutar UNA vez con la carta vacía.
--   Si ya hay categorías, no hace nada (aviso). Para recargar, borra antes productos y categorías.
-- Precios en céntimos con IVA incluido. Productos sin precio en la carta original («Consultar»)
-- se crean ocultos (active=false) con precio 0: ponles precio y actívalos en Panel → Carta.
-- Alérgenos ORIENTATIVOS (asignados sin receta): el restaurante debe revisarlos.
-- Las fotos se sirven desde la web (/carta/*.webp, carpeta web/public/carta).

do $$
declare
  c uuid;
  p uuid;
begin
  if exists (select 1 from public.categories) then
    raise notice 'La carta ya tiene categorías: no se carga nada.';
    return;
  end if;

  -- Nuestras Empanadas
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Nuestras Empanadas', 'Our Empanadas', 'De elaboración propia', 'Made in-house', 1) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Salteña Mixta', 'Mixed Salteña', 'Empanada al horno rellena de ternera y pollo con aceituna y especias. Muy jugosa y semipicante.', 'Oven-baked empanada filled with beef and chicken, olive and spices. Very juicy and medium-spicy.', 310, '/carta/saltenas.webp', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Salteña de Pollo', 'Chicken Salteña', 'Empanada al horno rellena de pollo, especias y aceituna. Muy jugosa y semipicante.', 'Oven-baked empanada filled with chicken, spices and olive. Very juicy and medium-spicy.', 310, '/carta/saltenas.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Empanada de Pollo', 'Chicken Empanada', 'Empanada frita rellena de mucho pollo, especias, patatas y guisantes.', 'Fried empanada packed with chicken, spices, potato and peas.', 310, '/carta/emp-pollo.webp', true, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Empanada de Ternera', 'Beef Empanada', 'Empanada frita rellena de ternera, huevo, cebolleta y especias.', 'Fried empanada filled with beef, egg, spring onion and spices.', 310, '/carta/emp-ternera.webp', true, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Empanada Colombiana', 'Colombian Empanada', 'Empanada de maíz rellena de ternera, patata y especias.', 'Corn-flour empanada filled with beef, potato and spices.', 280, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5d/Empanada_colombiana.jpg/500px-Empanada_colombiana.jpg', true, 5);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Empanada de Queso Frita', 'Fried Cheese Empanada', 'Empanada de 4 quesos, frita.', 'Four-cheese empanada, fried.', 290, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2a/Empanada_de_queso_El_Bosque_Yokohama_02.jpg/500px-Empanada_de_queso_El_Bosque_Yokohama_02.jpg', true, 6) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Empanada de Queso al Horno', 'Baked Cheese Empanada', 'Empanada de 4 quesos, horneada.', 'Four-cheese empanada, oven-baked.', 290, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cf/Empanada_de_queso_El_Bosque_Yokohama_01.jpg/500px-Empanada_de_queso_El_Bosque_Yokohama_01.jpg', true, 7) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Empanada de Jamón York y Queso', 'Ham & Cheese Empanada', 'Empanada de jamón York y queso.', 'Ham and cheese empanada.', 280, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9d/Empanadas_argentinas_fritas_de_jam%C3%B3n_y_queso_%28Argentina%29.jpg/500px-Empanadas_argentinas_fritas_de_jam%C3%B3n_y_queso_%28Argentina%29.jpg', true, 8) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Empanada Caprese', 'Caprese Empanada', 'Empanada de queso, tomate cherry y albahaca.', 'Cheese, cherry tomato and basil empanada.', 280, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/77/Empanadas_de_carne_%28al_horno%29.jpg/500px-Empanadas_de_carne_%28al_horno%29.jpg', true, 9) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Pan de Queso (chipa, cuñapé, pan de bono)', 'Cheese Bread (chipa, cuñapé, pan de bono)', 'Pan elaborado con harina de mandioca y queso, asado al horno.', 'Bread made with cassava flour and cheese, oven-baked.', 190, '/carta/cunape.webp', true, 10) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');

  -- Humitas y carimañolas
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Humitas y carimañolas', 'Humitas & Carimañolas', 'Maíz y yuca', 'Corn & cassava', 2) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Humita', 'Humita (sweet corn cake)', 'Elaborada con maíz y queso, envuelta en hoja de maíz.', 'Made with corn and cheese, wrapped in a corn husk.', 450, '/carta/humita.webp', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Carimañola de Queso', 'Cheese Carimañola', 'Bollito de yuca (mandioca) relleno de queso mozzarella.', 'Cassava (yuca) dough ball filled with mozzarella cheese.', 350, '/carta/carimanola.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Carimañola de Ternera', 'Beef Carimañola', 'Yuca (mandioca) rellena de ternera y uvas pasas.', 'Cassava (yuca) filled with beef and raisins.', 580, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/66/Carima%C3%B1olas_por_dentro.jpg/500px-Carima%C3%B1olas_por_dentro.jpg', true, 3);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Papas Rellenas', 'Stuffed Potatoes (papas rellenas)', 'Patata rellena de ternera, aceituna, uvas pasas y huevo.', 'Potato stuffed with beef, olive, raisins and egg.', 580, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/69/Papa_rellena_de_Puerto_Rico.jpg/500px-Papa_rellena_de_Puerto_Rico.jpg', true, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'eggs');

  -- Combos
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Combos', 'Combos', null, null, 3) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Combo 1', 'Combo 1', 'Pollo 2 piezas, patatas fritas, arroz frito tres delicias (guisante, zanahoria y huevo) y bebida a elegir.', '2 pieces of chicken, fries, "three delights" fried rice (peas, carrot and egg) and a drink of your choice.', 1390, '/carta/combo1.webp', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs'), (p, 'soy');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Combo 2', 'Combo 2', 'Pollo 2 piezas, patatas fritas, arroz frito tres delicias (guisante, zanahoria y huevo), plátano frito y bebida a elegir.', '2 pieces of chicken, fries, "three delights" fried rice (peas, carrot and egg), fried plantain and a drink of your choice.', 1490, '/carta/combo2.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs'), (p, 'soy');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Combo 3', 'Combo 3', 'Pollo 2 piezas, yuca frita, arroz frito tres delicias (guisante, zanahoria y huevo), plátano frito y bebida a elegir.', '2 pieces of chicken, fried cassava, "three delights" fried rice (peas, carrot and egg), fried plantain and a drink of your choice.', 1590, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/34/Pollo_cinco_sabores_-_Cajamarca.JPG/500px-Pollo_cinco_sabores_-_Cajamarca.JPG', true, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs'), (p, 'soy');

  -- Menú de Pollo Frito
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Menú de Pollo Frito', 'Fried Chicken Menus', null, null, 4) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Menú 2 Piezas', '2-Piece Chicken Menu', 'Pollo 2 piezas, patatas fritas y bebida a elegir.', '2 pieces of chicken, fries and a drink of your choice.', 990, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/46/Fried_chicken333.jpg/500px-Fried_chicken333.jpg', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Menú Alitas Broaster 5 Piezas', 'Broaster Wings Menu, 5 Pieces', '5 alitas broaster, patatas fritas y bebida a elegir.', '5 broaster wings, fries and a drink of your choice.', 800, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d5/Fried_Chicken_Wings_%2854282490120%29.jpg/500px-Fried_Chicken_Wings_%2854282490120%29.jpg', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Menú Alitas BBQ 5 Piezas', 'BBQ Wings Menu, 5 Pieces', '5 alitas a la barbacoa, patatas fritas y bebida a elegir.', '5 BBQ wings, fries and a drink of your choice.', 800, 'https://upload.wikimedia.org/wikipedia/commons/1/18/Wings-fries-basket.jpg', true, 3);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Menú 3 Piezas', '3-Piece Chicken Menu', 'Pollo 3 piezas, patatas fritas y bebida a elegir.', '3 pieces of chicken, fries and a drink of your choice.', 1290, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/aa/Korean_fried_chicken_240206.jpg/500px-Korean_fried_chicken_240206.jpg', true, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Menú Alitas Broaster 10 Piezas', 'Broaster Wings Menu, 10 Pieces', '10 alitas broaster, patatas fritas y bebida a elegir.', '10 broaster wings, fries and a drink of your choice.', 1350, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f7/French_fries_and_fried_chicken_wings%2C_Everything_with_Fries%2C_Holland_Village%2C_Singapore_-_20121021.jpg/500px-French_fries_and_fried_chicken_wings%2C_Everything_with_Fries%2C_Holland_Village%2C_Singapore_-_20121021.jpg', true, 5) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Menú Alitas BBQ 10 Piezas', 'BBQ Wings Menu, 10 Pieces', '10 alitas a la barbacoa, patatas fritas y bebida a elegir.', '10 BBQ wings, fries and a drink of your choice.', 1350, '/carta/bbq10.webp', true, 6);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Menú 6 Piezas', '6-Piece Chicken Menu', 'Pollo 6 piezas, patatas fritas y 2 bebidas a elegir.', '6 pieces of chicken, fries and 2 drinks of your choice.', 2400, '/carta/pollo6.webp', true, 7) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');

  -- Pollo Asado
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Pollo Asado', 'Roast Chicken', null, null, 5) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Pollo Asado', 'Roast Chicken', '2 piezas de pollo, patatas fritas y fideos fritos.', '2 pieces of chicken, fries and fried noodles.', 1450, '/carta/pollo-asado.webp', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs'), (p, 'soy');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Pollo Asado con Plátano', 'Roast Chicken with Plantain', '2 piezas de pollo, patatas fritas, plátano frito y fideos fritos.', '2 pieces of chicken, fries, fried plantain and fried noodles.', 1550, '/carta/pollo-asado2.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs'), (p, 'soy');

  -- Menú Milanesa
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Menú Milanesa', 'Milanesa Menu', null, null, 6) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Milanesa de Ternera', 'Beef Milanesa (breaded cutlet)', 'Filete de ternera empanado, ensalada, patatas fritas y bebida a elegir.', 'Breaded beef cutlet, salad, fries and a drink of your choice.', 1390, '/carta/milanesa.webp', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Milanesa de Pollo', 'Chicken Milanesa (breaded cutlet)', 'Filete de pollo empanado, ensalada, patatas fritas y bebida a elegir.', 'Breaded chicken cutlet, salad, fries and a drink of your choice.', 1390, '/carta/milanesa.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs');

  -- Salchipapa
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Salchipapa', 'Salchipapa (sausage & fries)', null, null, 7) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Salchipapa', 'Salchipapa (sausage & fries)', 'Salchichas salteadas, patatas fritas y bebida a elegir.', 'Sautéed sausages, fries and a drink of your choice.', 800, '/carta/salchipapa.webp', true, 1);

  -- Arepas
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Arepas', 'Arepas (corn patties)', 'Hechas con maíz', 'Made with corn', 8) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Arepa Vegetariana', 'Vegetarian Arepa', 'De maíz, rellena de lechuga, tomate, aguacate, huevo duro y especias.', 'Corn arepa filled with lettuce, tomato, avocado, hard-boiled egg and spices.', 700, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d9/Colombian_Food%2C_Arepas.jpg/500px-Colombian_Food%2C_Arepas.jpg', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Arepa Reina Pepiada', 'Reina Pepiada Arepa', 'De maíz, rellena de pollo, aguacate, queso y especias.', 'Corn arepa filled with chicken, avocado, cheese and spices.', 700, '/carta/arepas.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Arepa de Ternera y Queso', 'Beef & Cheese Arepa', 'De maíz, rellena de ternera, queso y salsa rosa.', 'Corn arepa filled with beef, cheese and pink sauce.', 700, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d8/Arepa_de_carne_mechada.jpg/500px-Arepa_de_carne_mechada.jpg', true, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Arepa de Queso', 'Cheese Arepa', 'De maíz, rellena de queso.', 'Corn arepa filled with cheese.', 450, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/75/Arepa_de_queso_by_jslander.png/500px-Arepa_de_queso_by_jslander.png', true, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');

  -- Extras
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Extras', 'Sides', null, null, 9) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Plátano Verde', 'Green Plantain', 'Patacón.', 'Fried green plantain (patacón).', 500, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3b/Patacones_con_queso_-_Barranquilla.jpg/500px-Patacones_con_queso_-_Barranquilla.jpg', true, 1);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Arroz Frito', 'Fried Rice', 'Arroz frito tres delicias (guisante, zanahoria y huevo).', '"Three delights" fried rice (peas, carrot and egg).', 500, '/carta/arroz-frito.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'eggs'), (p, 'soy'), (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Plátano Dulce Frito', 'Fried Sweet Plantain', 'Rodajas de plátano maduro fritas, doradas y tiernas, con dulzor natural.', 'Fried ripe plantain slices, golden and tender, naturally sweet.', 500, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/08/Fried_ripe_plantain.jpg/500px-Fried_ripe_plantain.jpg', true, 3);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Yuca Frita', 'Fried Cassava (Yuca)', 'Trozos de yuca (mandioca) frita.', 'Fried cassava (yuca) pieces.', 500, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/85/Mandioca_frita_en_restaurante_de_Argentina.jpg/500px-Mandioca_frita_en_restaurante_de_Argentina.jpg', true, 4);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Patatas Fritas', 'French Fries', 'Patatas cortadas y fritas.', 'Freshly cut fried potatoes.', 450, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/83/French_Fries.JPG/500px-French_Fries.JPG', true, 5);

  -- Bocadillos
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Bocadillos', 'Baguettes', 'Pan rústico · Extras: queso 2,00 € · huevo 2,50 € · beicon 3,50 € · patatas 3,50 €', 'Rustic bread · Extras: cheese €2.00 · egg €2.50 · bacon €3.50 · fries €3.50', 10) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Aguacate', 'Avocado Baguette', 'Pan rústico, base de lechuga, tomate y aguacate.', 'Rustic bread with a lettuce base, tomato and avocado.', 650, '/carta/boc-aguacate.webp', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Atún', 'Tuna Baguette', 'Pan rústico relleno de atún, especias, ensalada de tomate, lechuga y aceituna. Muy jugoso.', 'Rustic bread filled with tuna, spices, tomato salad, lettuce and olive. Very juicy.', 650, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/88/Bocadillo_at%C3%BAn.JPG/500px-Bocadillo_at%C3%BAn.JPG', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'fish');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Pollo', 'Chicken Baguette', 'Pan rústico relleno de pollo, queso, especias, ensalada y mayonesa. Muy jugoso.', 'Rustic bread filled with chicken, cheese, spices, salad and mayonnaise. Very juicy.', 650, '/carta/boc-pollo.webp', true, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Lomo', 'Pork Loin Baguette', 'Pan rústico relleno de lomo, queso, especias y ensalada. Muy jugoso.', 'Rustic bread filled with pork loin, cheese, spices and salad. Very juicy.', 650, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/82/3.-BOCADILLO-LOMO-Y-QUESO-min-scaled.jpg/500px-3.-BOCADILLO-LOMO-Y-QUESO-min-scaled.jpg', true, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Beicon', 'Bacon Baguette', 'Pan rústico relleno de beicon, queso, especias y ensalada. Muy jugoso.', 'Rustic bread filled with bacon, cheese, spices and salad. Very juicy.', 650, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a9/Bocadillo_Espa%C3%B1ol.jpg/500px-Bocadillo_Espa%C3%B1ol.jpg', true, 5) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Tortilla', 'Omelette Baguette', 'Pan rústico relleno de tortilla de huevo, queso, especias y ensalada. Muy jugoso.', 'Rustic bread filled with egg omelette, cheese, spices and salad. Very juicy.', 500, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e2/Bocadillo_de_Tortilla_de_patatas_-_34.jpg/500px-Bocadillo_de_Tortilla_de_patatas_-_34.jpg', true, 6) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Milanesa (Ternera o Pollo)', 'Milanesa Baguette (Beef or Chicken)', 'Pan rústico relleno de milanesa frita con queso, especias y ensalada. Muy jugoso.', 'Rustic bread filled with fried breaded cutlet, cheese, spices and salad. Very juicy.', 700, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/94/S%C3%A1ndwich_de_milanesa_tucumano.jpg/500px-S%C3%A1ndwich_de_milanesa_tucumano.jpg', true, 7) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Jamón Serrano y Queso', 'Serrano Ham & Cheese Baguette', 'Pan rústico relleno de jamón serrano y queso, con ensalada.', 'Rustic bread filled with Serrano ham and cheese, with salad.', 480, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/16/Bocadillo_de_Jam%C3%B3n_Serrano_-_travelwayoflife.jpg/500px-Bocadillo_de_Jam%C3%B3n_Serrano_-_travelwayoflife.jpg', true, 8) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Jamón York y Queso', 'Ham & Cheese Baguette', 'Pan rústico relleno de jamón York y queso, con ensalada.', 'Rustic bread filled with cooked ham and cheese, with salad.', 480, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/Caf%C3%A9_con_leche_y_bocata_de_jam%C3%B3n_serrano_con_queso.001_-_Valen%C3%A7a_do_Minho.jpg/500px-Caf%C3%A9_con_leche_y_bocata_de_jam%C3%B3n_serrano_con_queso.001_-_Valen%C3%A7a_do_Minho.jpg', true, 9) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Bocadillo de Queso', 'Cheese Baguette', 'Pan rústico relleno de queso cheddar.', 'Rustic bread filled with cheddar cheese.', 420, null, true, 10) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');

  -- Sándwiches
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Sándwiches', 'Sandwiches', 'Pan de molde', 'Sliced bread', 11) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sándwich Simple', 'Simple Sandwich', 'Pan de molde relleno de jamón y queso.', 'Sliced bread filled with ham and cheese.', 300, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fb/Key_West_Cuban_mix.jpg/500px-Key_West_Cuban_mix.jpg', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sándwich Triple Vegetal', 'Triple Veggie Sandwich', 'Pan de molde relleno de tomate, huevo cocido, aguacate, especias y salsa. Muy jugoso.', 'Sliced bread filled with tomato, boiled egg, avocado, spices and sauce. Very juicy.', 550, null, true, 2);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sándwich de Atún', 'Tuna Sandwich', 'Pan de molde relleno de atún, queso, especias, ensalada y mayonesa. Muy jugoso.', 'Sliced bread filled with tuna, cheese, spices, salad and mayonnaise. Very juicy.', 650, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6c/Tuna_salad_sandwich_%281%29.jpg/500px-Tuna_salad_sandwich_%281%29.jpg', true, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'fish'), (p, 'milk'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sándwich Cubano', 'Cuban Sandwich', 'Pan de molde relleno de lomo, queso, salsa, especias y ensalada. Muy jugoso.', 'Sliced bread filled with pork loin, cheese, sauce, spices and salad. Very juicy.', 750, '/carta/sandwich.webp', true, 4);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sándwich de Bacon', 'Bacon Sandwich', 'Pan de molde relleno de beicon, queso, especias, ensalada y salsa. Muy jugoso.', 'Sliced bread filled with bacon, cheese, spices, salad and sauce. Very juicy.', 750, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6f/Bacon_Sandwich_Day.jpg/500px-Bacon_Sandwich_Day.jpg', true, 5);

  -- Tostadas
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Tostadas', 'Toasts (tostadas)', 'Pan rústico · Extras: queso 2,00 € · huevo 2,50 € · beicon 2,50 € · patatas 3,50 €', 'Rustic bread · Extras: cheese €2.00 · egg €2.50 · bacon €2.50 · fries €3.50', 12) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tostada Simple', 'Plain Toast', 'Pan rústico, base de aceite de oliva y sal.', 'Rustic bread with olive oil and salt.', 200, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c4/Rodajas_de_pan_con_aceite_de_oliva_tostadas_al_horno%2C_gastronom%C3%ADa_valenciana.jpg/500px-Rodajas_de_pan_con_aceite_de_oliva_tostadas_al_horno%2C_gastronom%C3%ADa_valenciana.jpg', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tostada con Tomate', 'Tomato Toast', 'Pan rústico, base de aceite de oliva, tomate y sal.', 'Rustic bread with olive oil, tomato and salt.', 210, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1b/Pa_amb_tom%C3%A0quet_-_001.jpg/500px-Pa_amb_tom%C3%A0quet_-_001.jpg', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tostada de Jamón Serrano y Queso', 'Serrano Ham & Cheese Toast', 'Pan rústico con tomate, jamón serrano y queso.', 'Rustic bread with tomato, Serrano ham and cheese.', 450, '/carta/tostada.webp', true, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tostada de Jamón York y Queso', 'Ham & Cheese Toast', 'Pan rústico relleno de jamón York y queso.', 'Rustic bread with cooked ham and cheese.', 420, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c4/Ham%26Cheese_Toast.jpg/500px-Ham%26Cheese_Toast.jpg', true, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tostada de Queso', 'Cheese Toast', 'Pan rústico con tomate y queso.', 'Rustic bread with tomato and cheese.', 390, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/ba/Cheese_on_toast_hi_res.jpg/500px-Cheese_on_toast_hi_res.jpg', true, 5) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tostada de Aguacate', 'Avocado Toast', 'Pan rústico con aguacate, huevos, tomate y especias. Muy jugosa.', 'Rustic bread with avocado, eggs, tomato and spices. Very juicy.', 650, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/be/Skinny-Fried-Egg-and-Avocado-Toast_%2835944260285%29.jpg/500px-Skinny-Fried-Egg-and-Avocado-Toast_%2835944260285%29.jpg', true, 6) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'eggs');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tostada de Burrata', 'Burrata Toast', 'Pan rústico con burrata, tomate y especias. Muy jugosa.', 'Rustic bread with burrata, tomato and spices. Very juicy.', 650, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cc/Burrata_-_Nanninella.jpg/500px-Burrata_-_Nanninella.jpg', true, 7) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten'), (p, 'milk');

  -- Naturales y zumos
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Naturales y zumos', 'Fresh Drinks & Juices', 'Recién hechos', 'Freshly made', 13) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Zumo de Naranja Natural (grande)', 'Freshly Squeezed Orange Juice (large)', null, null, 500, '/carta/d-naranja-g.webp', true, 1);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Zumo de Naranja Natural (pequeño)', 'Freshly Squeezed Orange Juice (small)', null, null, 350, '/carta/d-naranja-p.webp', true, 2);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Limonada Natural', 'Fresh Lemonade', null, null, 500, '/carta/d-limonada.webp', true, 3);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Limonada de Coco Natural', 'Fresh Coconut Lemonade', null, null, 500, '/carta/d-limonada-coco.webp', true, 4);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Limonada Brasileña Natural', 'Fresh Brazilian Lemonade', null, null, 500, '/carta/d-limonada-br.webp', true, 5) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Mocochinchi Natural', 'Fresh Mocochinchi (dried-peach drink)', null, null, 260, '/carta/d-mocochinchi.webp', true, 6) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'sulphites');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Zumos 200 ml', 'Juices, 200 ml', 'Melocotón, piña, manzana, naranja o pera.', 'Peach, pineapple, apple, orange or pear.', 220, '/carta/d-zumos.webp', true, 7);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Lacao 200 ml', 'Chocolate Milk (Cacaolat), 200 ml', null, null, 290, '/carta/d-lacao.webp', true, 8) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');

  -- Smoothies
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Smoothies', 'Smoothies', 'De fruta · Leche vegetal o sin lactosa +0,50 € · Fruta extra +0,50 €', 'Fruit-based · Plant-based or lactose-free milk +€0.50 · Extra fruit +€0.50', 14) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Fresa', 'Strawberry Smoothie', null, null, 500, '/carta/s-fresa.webp', true, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Mora', 'Blackberry Smoothie', null, null, 500, '/carta/s-mora.webp', true, 2) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Maracuyá', 'Passion Fruit Smoothie', null, null, 500, '/carta/s-maracuya.webp', true, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Mango', 'Mango Smoothie', null, null, 500, '/carta/s-mango.webp', true, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Piña', 'Pineapple Smoothie', null, null, 500, '/carta/s-pina.webp', true, 5) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Banana', 'Banana Smoothie', null, null, 500, '/carta/s-banana.webp', true, 6) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Guayaba', 'Guava Smoothie', null, null, 500, '/carta/s-guayaba.webp', true, 7) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Guanábana', 'Soursop Smoothie', null, null, 500, '/carta/s-guanabana.webp', true, 8) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Papaya', 'Papaya Smoothie', null, null, 500, '/carta/s-papaya.webp', true, 9) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Lulo', 'Lulo Smoothie', null, null, 500, '/carta/s-lulo.webp', true, 10) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Piña Colada', 'Piña Colada Smoothie', null, null, 500, '/carta/s-colada.webp', true, 11) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Smoothie de Açaí', 'Açaí Smoothie', null, null, 600, '/carta/s-acai.webp', true, 12) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');

  -- Refrescos y agua
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Refrescos y agua', 'Soft Drinks & Water', null, null, 15) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Agua Mineral de Medio Litro', 'Mineral Water, 0.5 L', null, null, 180, '/carta/t-agua.webp', true, 1);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Agua con Gas 300 ml', 'Sparkling Water, 300 ml', null, null, 260, '/carta/d-agua-gas.webp', true, 2);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Coca-Cola Lata 330 ml', 'Coca-Cola Can, 330 ml', null, null, 260, '/carta/t-coca.webp', true, 3);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Coca-Cola Zero Lata 330 ml', 'Coca-Cola Zero Can, 330 ml', null, null, 260, '/carta/t-zero.webp', true, 4);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Coca-Cola 350 ml', 'Coca-Cola, 350 ml', 'Normal, Zero o Zero Zero.', 'Regular, Zero or Zero Zero.', 290, '/carta/t-coca.webp', true, 5);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Coca-Cola 500 ml', 'Coca-Cola, 500 ml', 'Normal o Zero.', 'Regular or Zero.', 320, '/carta/d-cola500.webp', true, 6);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sprite, Fanta Naranja o Aquarius 350 ml', 'Sprite, Fanta Orange or Aquarius, 350 ml', 'Aquarius de naranja o de limón.', 'Aquarius orange or lemon.', 280, '/carta/d-trio.webp', true, 7);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Aquarius y Fuze Tea 330 ml', 'Aquarius & Fuze Tea, 330 ml', 'Aquarius naranja o limón; Fuze Tea maracuyá o limón.', 'Aquarius orange or lemon; Fuze Tea passion fruit or lemon.', 260, '/carta/d-aquarius-fuze.webp', true, 8);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Tónica 200 ml', 'Tonic Water, 200 ml', null, null, 290, '/carta/d-tonica.webp', true, 9);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Red Bull 200 ml', 'Red Bull, 200 ml', null, null, 290, '/carta/d-redbull.webp', true, 10);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Monster 200 ml', 'Monster, 200 ml', null, null, 290, '/carta/d-monster.webp', true, 11);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'La Colombiana', 'La Colombiana (Colombian soda)', null, null, 320, '/carta/d-colombiana.webp', true, 12);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Pony Malta 33 cl', 'Pony Malta (malt drink), 33 cl', null, null, 320, '/carta/t-pony.webp', true, 13) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Postobón Uva 500 ml', 'Postobón Grape Soda, 500 ml', null, null, 350, '/carta/t-postobon.webp', true, 14);

  -- Cervezas
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Cervezas', 'Beers', 'Frías', 'Ice cold', 16) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Estrella Galicia 33 cl', 'Estrella Galicia, 33 cl', null, null, 0, '/carta/d-eg.webp', false, 1) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Estrella Galicia Sin Gluten 33 cl', 'Estrella Galicia Gluten-Free, 33 cl', null, null, 0, '/carta/d-eg-sg.webp', false, 2);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Estrella Galicia 0,0 33 cl', 'Estrella Galicia 0.0, 33 cl', null, null, 0, '/carta/d-eg-00.webp', false, 3) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Radler 33 cl', 'Radler, 33 cl', null, null, 0, '/carta/d-radler.webp', false, 4) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Ladrón de Manzanas 33 cl', 'Ladrón de Manzanas (cider), 33 cl', null, null, 0, '/carta/d-ladron.webp', false, 5) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'sulphites');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Coronita 33 cl', 'Coronita, 33 cl', null, null, 0, '/carta/d-coronita.webp', false, 6) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Heineken 33 cl', 'Heineken, 33 cl', null, null, 0, '/carta/d-heineken.webp', false, 7) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Heineken Lata 33 cl (para llevar)', 'Heineken Can, 33 cl (to take away)', null, null, 280, '/carta/d-heineken-lata.webp', true, 8) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Coronita Lata 33 cl (para llevar)', 'Coronita Can, 33 cl (to take away)', null, null, 280, '/carta/d-coronita-lata.webp', true, 9) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Caña', 'Draught Beer (caña)', null, null, 0, '/carta/d-cana.webp', false, 10) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sandy', 'Sandy (beer with lemonade)', null, null, 0, '/carta/d-sandy.webp', false, 11) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Caña Jarra', 'Draught Beer, Large Mug', null, null, 0, '/carta/d-cana-jarra.webp', false, 12) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Sandy en Jarra', 'Sandy, Large Mug', null, null, 0, '/carta/d-sandy-jarra.webp', false, 13) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'gluten');

  -- Combinados y copas
  insert into public.categories (name_es, name_en, description_es, description_en, sort_order)
  values ('Combinados y copas', 'Mixed Drinks & Spirits', 'Para brindar', 'Cheers', 17) returning id into c;
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Gin-Tonic Beefeater', 'Beefeater Gin & Tonic', null, null, 800, '/carta/d-gt-beefeater.webp', true, 1);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Gin-Tonic Premium', 'Premium Gin & Tonic', 'Bombay Sapphire u Original.', 'Bombay Sapphire or Original.', 800, '/carta/d-gt-premium.webp', true, 2);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Combinado de Whisky', 'Whisky Mixed Drink', 'Ballantine''s, J&B o Johnnie Walker.', 'Ballantine''s, J&B or Johnnie Walker.', 800, '/carta/d-whisky-c.webp', true, 3);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Combinado de Ron', 'Rum Mixed Drink', 'Barceló, Añejo, Brugal o Havana Club.', 'Barceló, Añejo, Brugal or Havana Club.', 800, '/carta/d-ron-c.webp', true, 4);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Martini Bianco con Sprite o Tónica', 'Martini Bianco with Sprite or Tonic', null, null, 800, '/carta/d-martini-c.webp', true, 5) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'sulphites');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Copa de Hierbas / Coñac', 'Herbal Liqueur / Cognac, glass', null, null, 450, '/carta/d-hierbas.webp', true, 6);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Copa de Whisky', 'Whisky, glass', 'Johnnie Walker o Ballantine''s.', 'Johnnie Walker or Ballantine''s.', 450, '/carta/d-whisky.webp', true, 7);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Copa de Baileys', 'Baileys, glass', null, null, 470, '/carta/d-baileys.webp', true, 8) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'milk');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Copa de Brandy / Coñac', 'Brandy / Cognac, glass', null, null, 470, '/carta/d-brandy.webp', true, 9);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Copa de Jägermeister', 'Jägermeister, glass', null, null, 400, '/carta/d-jager.webp', true, 10);
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Copa de Martini Bianco / Rosso', 'Martini Bianco / Rosso, glass', null, null, 400, '/carta/d-martini.webp', true, 11) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'sulphites');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Vino Blanco (copa)', 'White Wine, glass', null, null, 450, '/carta/d-vino-b.webp', true, 12) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'sulphites');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Vino Tinto (copa)', 'Red Wine, glass', null, null, 450, '/carta/d-vino-t.webp', true, 13) returning id into p;
  insert into public.product_allergens (product_id, allergen_code) values (p, 'sulphites');
  insert into public.products (category_id, name_es, name_en, description_es, description_en, price_cents, image_url, active, sort_order)
  values (c, 'Chupitos', 'Shots', null, null, 300, '/carta/d-chupitos.webp', true, 14);
end $$;

commit;

-- ---------------------------------------------------------------------------
-- Mesas 1 a 31 (cada una con su código secreto para el QR/NFC)
-- ---------------------------------------------------------------------------
insert into public.tables (number) select n from generate_series(1, 31) n on conflict (number) do nothing;
