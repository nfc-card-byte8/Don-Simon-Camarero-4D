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
