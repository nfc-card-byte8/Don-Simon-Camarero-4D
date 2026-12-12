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
