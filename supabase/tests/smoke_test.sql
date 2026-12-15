-- Prueba de humo de las migraciones. Se ejecuta con scripts/test-db.sh
\set ON_ERROR_STOP on
\set QUIET on

-- Personal de prueba
insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000a'),  -- admin
  ('00000000-0000-0000-0000-00000000000b'),  -- owner
  ('00000000-0000-0000-0000-00000000000c'),  -- cashier
  ('00000000-0000-0000-0000-00000000000d');  -- sin perfil
insert into public.staff_profiles (user_id, full_name, role) values
  ('00000000-0000-0000-0000-00000000000a', 'Admin', 'admin'),
  ('00000000-0000-0000-0000-00000000000b', 'Dueño', 'owner'),
  ('00000000-0000-0000-0000-00000000000c', 'Cajero', 'cashier');

create temp table t_ctx (k text primary key, v text);
grant all on t_ctx to anon, authenticated, service_role;
insert into t_ctx select 'token', token from public.tables where number = 1;
insert into t_ctx select 'p_bravas', id::text from public.products where name_es = 'Patatas bravas';
insert into t_ctx select 'p_cana',   id::text from public.products where name_es = 'Caña';

-- ===================== COMENSAL (anon) =====================
set role anon;
reset request.jwt.claim.sub;

do $$
declare n int; r record; tok text := (select v from t_ctx where k='token');
begin
  select count(*) into n from public.products;           assert n = 5, 'anon ve la carta';
  select count(*) into n from public.allergens;          assert n = 14, 'anon ve alérgenos';
  begin select count(*) into n from public.tables; assert false, 'anon NO ve mesas'; exception when insufficient_privilege then null; end;
  begin select count(*) into n from public.orders; assert false, 'anon NO ve pedidos'; exception when insufficient_privilege then null; end;
  select * into r from public.get_table(tok);            assert r.number = 1, 'get_table';
  select * into r from public.get_table('falso');        assert r is null, 'token falso';

  -- pedido en efectivo: 2 bravas + 3 cañas = 1100 + 600
  select * into r from public.create_order(tok, 'cash',
    jsonb_build_array(
      jsonb_build_object('product_id', (select v from t_ctx where k='p_bravas'), 'quantity', 2, 'notes', 'poco picante'),
      jsonb_build_object('product_id', (select v from t_ctx where k='p_cana'), 'quantity', 3)),
    'Somos 4');
  assert r.total_cents = 1700, 'total calculado en servidor: ' || r.total_cents;
  insert into t_ctx values ('cash_order', r.order_id::text);

  select * into r from public.get_order_status((select v::uuid from t_ctx where k='cash_order'), tok);
  assert r.status = 'pending' and r.serial is null and jsonb_array_length(r.items) = 2, 'estado pendiente';
  select * into r from public.get_order_status((select v::uuid from t_ctx where k='cash_order'), 'falso');
  assert r is null, 'estado con token falso no devuelve nada';

  -- pedido con tarjeta
  -- el nombre es opcional (si viene, se limpia y se guarda)
  select * into r from public.create_order(tok, 'card',
    jsonb_build_array(jsonb_build_object('product_id', (select v from t_ctx where k='p_cana'), 'quantity', 1)), null,
    E'  Ana \t  María  ');
  select * into r from public.get_order_status(r.order_id, tok);
  assert r.customer_name = 'Ana María', 'nombre limpio: ' || coalesce(r.customer_name, 'null');
  insert into t_ctx values ('card_order', r.order_id::text);

  begin perform public.create_order('falso', 'cash', '[{"product_id":"00000000-0000-0000-0000-000000000000","quantity":1}]');
        assert false, 'debía fallar'; exception when raise_exception then null; end;
  begin perform public.create_order(tok, 'cash', '[{"product_id":"00000000-0000-0000-0000-000000000000","quantity":1}]');
        assert false, 'debía fallar'; exception when raise_exception then null; end;
  begin perform public.create_order(tok, 'cash', '[]');
        assert false, 'debía fallar'; exception when raise_exception then null; end;
  begin perform public.confirm_cash_payment((select v::uuid from t_ctx where k='cash_order'));
        assert false, 'anon no confirma'; exception when insufficient_privilege then null; end;
  begin insert into public.orders (table_id, payment_method, vat_rate) values (gen_random_uuid(), 'cash', 10);
        assert false, 'anon no inserta'; exception when insufficient_privilege then null; end;
end $$;

-- ===================== USUARIO SIN PERFIL =====================
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
do $$ declare n int; begin
  select count(*) into n from public.orders; assert n = 0, 'sin perfil no ve pedidos';
  begin perform public.confirm_cash_payment((select v::uuid from t_ctx where k='cash_order'));
        assert false, 'sin perfil no confirma'; exception when insufficient_privilege then null; end;
end $$;

-- ===================== CAJERO =====================
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
do $$ declare r record; n int; begin
  select count(*) into n from public.orders; assert n = 2, 'cajero ve pedidos';
  -- efectivo de mesa: la caja puede poner el nombre al cobrar (opcional)
  select * into r from public.confirm_cash_payment((select v::uuid from t_ctx where k='cash_order'), ' Juan ');
  assert r.status = 'confirmed' and r.daily_number = 1, 'confirmado con nº 1';
  assert r.customer_name = 'Juan', 'nombre puesto por la caja';
  assert r.serial = to_char(public.current_service_date(), 'DD/MM/YYYY') || '/1', 'serial ' || r.serial;
  -- idempotente
  select * into r from public.confirm_cash_payment((select v::uuid from t_ctx where k='cash_order'));
  assert r.daily_number = 1, 'idempotente';
  select count(*) into n from public.payments; assert n = 1, 'un solo pago';

  -- impresión
  select count(*) into n from public.claim_print_jobs(); assert n = 1, 'un trabajo de impresión';
  select count(*) into n from public.claim_print_jobs(); assert n = 0, 'ya reclamado';
  perform public.complete_print_job((select id from public.print_jobs limit 1), true);
  perform public.request_reprint((select v::uuid from t_ctx where k='cash_order'));
  select count(*) into n from public.claim_print_jobs(); assert n = 1, 'reimpresión';

  -- estados
  select * into r from public.set_order_status((select v::uuid from t_ctx where k='cash_order'), 'ready');  assert r.status = 'ready';
  select * into r from public.set_order_status((select v::uuid from t_ctx where k='cash_order'), 'served'); assert r.status = 'served';
  begin perform public.set_order_status((select v::uuid from t_ctx where k='cash_order'), 'ready');
        assert false, 'no se vuelve atrás'; exception when raise_exception then null; end;
  begin perform public.cancel_order((select v::uuid from t_ctx where k='cash_order'));
        assert false, 'cajero no anula cobrados'; exception when insufficient_privilege then null; end;
  update public.products set price_cents = 1;   -- RLS: 0 filas afectadas
  select count(*) into n from public.products where price_cents = 1; assert n = 0, 'cajero no cambia precios';
  perform public.set_product_available((select v::uuid from t_ctx where k='p_cana'), false);
  begin insert into public.staff_profiles values ('00000000-0000-0000-0000-00000000000d', 'x', 'cashier');
        assert false, 'cajero no da de alta personal'; exception when insufficient_privilege then null; end;
end $$;

-- ===================== STRIPE (service_role) =====================
set role service_role;
do $$ declare r record; amt int; begin
  amt := public.register_card_payment((select v::uuid from t_ctx where k='card_order'), 'pi_test_1');
  assert amt = 200, 'importe a cobrar';
  begin perform public.confirm_card_payment('pi_test_1', 199);
        assert false, 'importe distinto'; exception when raise_exception then null; end;
  select * into r from public.confirm_card_payment('pi_test_1', 200, '{"id":"evt_1"}');
  assert r.status = 'confirmed' and r.daily_number = 2, 'tarjeta confirmada nº 2';
  select * into r from public.confirm_card_payment('pi_test_1', 200);   -- webhook repetido
  assert r.daily_number = 2, 'webhook idempotente';
end $$;

-- ===================== DUEÑO =====================
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ declare r record; n int; begin
  insert into public.staff_profiles values ('00000000-0000-0000-0000-00000000000d', 'Nuevo', 'cashier');
  begin insert into public.staff_profiles (user_id, full_name, role) values ('00000000-0000-0000-0000-00000000000d', 'x', 'admin');
        assert false, 'dueño no crea admins'; exception when insufficient_privilege or unique_violation then null; end;
  update public.products set price_cents = 600 where name_es = 'Patatas bravas';
  select * into r from public.cancel_order((select v::uuid from t_ctx where k='card_order'), 'Error');
  assert r.status = 'cancelled' and r.serial is not null, 'anulado conserva serie';

  select * into r from public.report_daily;
  assert r.orders_count = 1 and r.total_cents = 1700 and r.cash_cents = 1700
     and r.cancelled_count = 1 and r.cancelled_cents = 200, 'informe diario: ' || row_to_json(r)::text;
  assert r.net_cents + r.vat_cents = r.total_cents, 'neto + IVA = total';
  select * into r from public.report_monthly; assert r.orders_count = 1;
  select * into r from public.report_yearly;  assert r.total_cents = 1700;
  select count(*) into n from public.report_product_sales_daily; assert n = 2;
end $$;

-- ===================== NOMBRE OPCIONAL =====================
-- Pedido de mesa sin nombre (efectivo y tarjeta) y cobro en caja sin nombre.
reset role;
do $$ declare tok text := (select v from t_ctx where k='token'); r record; oid uuid; begin
  set local role anon;
  select * into r from public.create_order(tok, 'card',
    jsonb_build_array(jsonb_build_object('product_id', (select v from t_ctx where k='p_bravas'), 'quantity', 1)), null, '   ');
  assert r.order_id is not null, 'tarjeta sin nombre permitida';
  select * into r from public.create_order(tok, 'cash',
    jsonb_build_array(jsonb_build_object('product_id', (select v from t_ctx where k='p_bravas'), 'quantity', 1)));
  oid := r.order_id;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', true);
  select * into r from public.confirm_cash_payment(oid);
  assert r.status = 'confirmed' and r.customer_name is null, 'cobro en efectivo sin nombre';
end $$;

-- ===================== CONCURRENCIA DEL CONTADOR =====================
reset role;
do $$ declare d date := '2026-01-01'; i int; n int; begin
  for i in 1..100 loop perform public.next_daily_number(d); end loop;
  select last_number into n from public.daily_counters where service_date = d; assert n = 100;
  assert public.format_serial(d, 7) = '01/01/2026/7';
end $$;

\echo 'OK: todas las comprobaciones pasaron'
