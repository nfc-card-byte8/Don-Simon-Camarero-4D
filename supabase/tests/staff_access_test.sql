-- Pruebas del acceso con clave/PIN (migración staff_access). Se ejecuta con scripts/test-db.sh
\set ON_ERROR_STOP on
\set QUIET on
reset role;
reset request.jwt.claim.sub;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),  -- admin
  ('00000000-0000-0000-0000-0000000000b1'),  -- dueño
  ('00000000-0000-0000-0000-0000000000c1'),  -- camarero Ana
  ('00000000-0000-0000-0000-0000000000c2');  -- camarero Beto
insert into public.staff_profiles (user_id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'Admin 2', 'admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'Dueño 2', 'owner'),
  ('00000000-0000-0000-0000-0000000000c1', 'Ana', 'cashier'),
  ('00000000-0000-0000-0000-0000000000c2', 'Beto', 'cashier');

-- Alta como service_role (lo que hace /api/staff y el primer arranque)
set role service_role;
do $$ begin
  perform public.set_staff_secret('00000000-0000-0000-0000-0000000000a1', 'admin-secreta');
  perform public.set_staff_secret('00000000-0000-0000-0000-0000000000b1', 'dueno-secreta');
  perform public.set_staff_secret('00000000-0000-0000-0000-0000000000c1', '1234');
end $$;
reset role;

do $$ begin
  assert (select secret_hash from public.staff_secrets where user_id = '00000000-0000-0000-0000-0000000000c1') <> '1234',
    'el PIN se guarda con hash';
end $$;

-- ===================== anon: sólo ve la lista de camareros =====================
set role anon;
do $$ declare n int; begin
  select count(*) into n from public.list_login_staff(); assert n = 1, 'sólo camareros con PIN: ' || n;
  begin perform 1 from public.staff_secrets; assert false, 'anon no lee hashes';
  exception when insufficient_privilege then null; end;
  begin perform public.verify_staff_secret('admin', null, 'admin-secreta'); assert false, 'anon no verifica';
  exception when insufficient_privilege then null; end;
  begin perform public.set_staff_secret('00000000-0000-0000-0000-0000000000c1', '9999'); assert false, 'anon no cambia PIN';
  exception when insufficient_privilege then null; end;
end $$;

-- ===================== dueño: gestiona camareros y su propia clave =====================
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
do $$ declare n int; begin
  perform public.set_staff_secret('00000000-0000-0000-0000-0000000000c2', '5678');
  begin perform public.set_staff_secret('00000000-0000-0000-0000-0000000000c2', '1234'); assert false, 'PIN repetido';
  exception when unique_violation then null; end;
  begin perform public.set_staff_secret('00000000-0000-0000-0000-0000000000c2', '12a4'); assert false, 'PIN con letras';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_staff_secret('00000000-0000-0000-0000-0000000000a1', 'otra-clave'); assert false, 'dueño no toca admin';
  exception when insufficient_privilege then null; end;
  begin perform public.set_staff_secret('00000000-0000-0000-0000-0000000000b1', 'corta'); assert false, 'clave corta';
  exception when invalid_parameter_value then null; end;
  perform public.set_staff_secret('00000000-0000-0000-0000-0000000000b1', 'dueno-secreta');
  select count(*) into n from public.staff_with_secret(); assert n >= 4, 'el dueño ve quién tiene clave';
  begin perform 1 from public.staff_secrets; assert false, 'dueño no lee hashes';
  exception when insufficient_privilege then null; end;
end $$;

-- ===================== camarero: no gestiona claves =====================
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  begin perform public.set_staff_secret('00000000-0000-0000-0000-0000000000c1', '4321'); assert false, 'camarero no cambia PIN';
  exception when insufficient_privilege then null; end;
end $$;

-- ===================== admin: cambia la clave del dueño =====================
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
do $$ begin perform public.set_staff_secret('00000000-0000-0000-0000-0000000000b1', 'dueno-nueva'); end $$;

-- ===================== verificación (service_role) =====================
reset request.jwt.claim.sub;
set role service_role;
do $$ declare r record; i int; begin
  select * into r from public.verify_staff_secret('admin', null, 'admin-secreta');
  assert r.user_id = '00000000-0000-0000-0000-0000000000a1', 'admin entra';
  select * into r from public.verify_staff_secret('owner', null, 'dueno-secreta');
  assert r.user_id is null, 'la clave vieja del dueño ya no vale';
  select * into r from public.verify_staff_secret('owner', null, 'dueno-nueva');
  assert r.user_id = '00000000-0000-0000-0000-0000000000b1', 'dueño entra con la clave nueva';
  select * into r from public.verify_staff_secret('owner', null, 'admin-secreta');
  assert r.user_id is null, 'la clave de admin no abre la cuenta del dueño';
  select * into r from public.verify_staff_secret('cashier', '00000000-0000-0000-0000-0000000000c2', '1234');
  assert r.user_id is null, 'el PIN de Ana no abre la cuenta de Beto';
  select * into r from public.verify_staff_secret('cashier', '00000000-0000-0000-0000-0000000000c1', '1234');
  assert r.user_id = '00000000-0000-0000-0000-0000000000c1', 'Ana entra';

  -- Fuerza bruta contra Beto: 4 fallos libres, el 5º bloquea
  delete from public.login_attempts where key = 'staff:00000000-0000-0000-0000-0000000000c2';
  for i in 1..4 loop
    select * into r from public.verify_staff_secret('cashier', '00000000-0000-0000-0000-0000000000c2', '000' || i);
    assert r.user_id is null and r.locked_seconds = 0, 'fallo ' || i || ' sin bloqueo';
  end loop;
  select * into r from public.verify_staff_secret('cashier', '00000000-0000-0000-0000-0000000000c2', '0005');
  assert r.locked_seconds = 30, 'el 5º fallo bloquea 30 s: ' || r.locked_seconds;
  select * into r from public.verify_staff_secret('cashier', '00000000-0000-0000-0000-0000000000c2', '5678');
  assert r.user_id is null and r.locked_seconds > 0, 'bloqueado aunque acierte';
  -- Ana no se ve afectada
  select * into r from public.verify_staff_secret('cashier', '00000000-0000-0000-0000-0000000000c1', '1234');
  assert r.user_id = '00000000-0000-0000-0000-0000000000c1', 'el bloqueo es por persona';
  -- Pasado el bloqueo, el siguiente fallo dobla el tiempo
  update public.login_attempts set locked_until = now() - interval '1 second' where key = 'staff:00000000-0000-0000-0000-0000000000c2';
  select * into r from public.verify_staff_secret('cashier', '00000000-0000-0000-0000-0000000000c2', '0006');
  assert r.locked_seconds = 60, 'segundo bloqueo 60 s: ' || r.locked_seconds;
  -- Acertar tras el bloqueo pone el contador a cero
  update public.login_attempts set locked_until = now() - interval '1 second' where key = 'staff:00000000-0000-0000-0000-0000000000c2';
  select * into r from public.verify_staff_secret('cashier', '00000000-0000-0000-0000-0000000000c2', '5678');
  assert r.user_id = '00000000-0000-0000-0000-0000000000c2', 'Beto entra';
  assert (select failures from public.login_attempts where key = 'staff:00000000-0000-0000-0000-0000000000c2') = 0, 'contador a cero';
end $$;
reset role;

-- Camarero desactivado: ni aparece en la lista ni entra
update public.staff_profiles set active = false where user_id = '00000000-0000-0000-0000-0000000000c1';
set role service_role;
do $$ declare r record; n int; begin
  select * into r from public.verify_staff_secret('cashier', '00000000-0000-0000-0000-0000000000c1', '1234');
  assert r.user_id is null, 'desactivado no entra';
  select count(*) into n from public.list_login_staff(); assert n = 1, 'desactivado no sale en la lista';
end $$;
reset role;

\echo 'OK: acceso con clave/PIN'
