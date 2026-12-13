-- Pruebas de la venta en barra / para llevar (create_counter_order).
-- Se ejecuta con scripts/test-db.sh, después de smoke_test.sql (reutiliza su personal y su carta).
\set ON_ERROR_STOP on
\set QUIET on
reset role;
reset request.jwt.claim.sub;
select set_config('test.token', token, false) from public.tables where number = 1 \g /dev/null
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000e1');  -- sin perfil
update public.products set available = true, active = true, price_cents = 550 where name_es = 'Patatas bravas';
update public.products set available = true, active = true, price_cents = 200 where name_es = 'Caña';

-- ===================== anon y usuario sin perfil: prohibido =====================
set role anon;
do $$ begin
  begin perform public.create_counter_order('bar', 'cash',
          jsonb_build_array(jsonb_build_object('product_id', (select id::text from public.products where name_es = 'Caña'), 'quantity', 1)));
        assert false, 'anon no crea ventas de barra';
  exception when insufficient_privilege then null; end;
  -- el comensal no puede pagar "con datáfono" desde la mesa
  begin perform public.create_order(current_setting('test.token'), 'terminal',
          jsonb_build_array(jsonb_build_object('product_id', (select id::text from public.products where name_es = 'Caña'), 'quantity', 1)));
        assert false, 'mesa con datáfono';
  exception when raise_exception then null; end;
end $$;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
do $$ begin
  begin perform public.create_counter_order('bar', 'cash',
          jsonb_build_array(jsonb_build_object('product_id', (select id::text from public.products where name_es = 'Caña'), 'quantity', 1)));
        assert false, 'sin perfil no crea ventas de barra';
  exception when insufficient_privilege then null; end;
end $$;

-- ===================== cajero =====================
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
do $$
declare r record; o public.orders; n int; before_cash bigint; before_total bigint; job record;
  cana text := (select id::text from public.products where name_es = 'Caña'); bravas text := (select id::text from public.products where name_es = 'Patatas bravas');
begin
  select coalesce(sum(total_cents), 0), coalesce(sum(cash_cents), 0) into before_total, before_cash from public.report_daily;

  -- Barra, efectivo, entrega 20 €: 1 bravas (550) + 2 cañas (400) = 950. Nombre opcional: "Pepe".
  o := public.create_counter_order('bar', 'cash',
         jsonb_build_array(jsonb_build_object('product_id', bravas, 'quantity', 1, 'notes', 'sin picante'),
                           jsonb_build_object('product_id', cana, 'quantity', 2)),
         'Cliente de pie', 2000, null, 'Pepe');
  assert o.customer_name = 'Pepe', 'nombre en barra';
  assert o.status = 'confirmed' and o.serial is not null and o.table_id is null and o.channel = 'bar', 'barra confirmada con serie';
  assert o.total_cents = 950, 'total barra: ' || o.total_cents;
  assert o.confirmed_by = '00000000-0000-0000-0000-00000000000c', 'confirmed_by = cajero';
  select * into r from public.payments p where p.order_id = o.id;
  assert r.method = 'cash' and r.status = 'succeeded' and r.tendered_cents = 2000 and r.received_by = o.confirmed_by, 'pago efectivo con entregado';
  select count(*) into n from public.print_jobs j where j.order_id = o.id and j.status = 'pending';
  assert n = 1, 'comanda en cola de impresión';

  -- Para llevar, datáfono: 3 cañas = 600
  o := public.create_counter_order('takeaway', 'terminal',
         jsonb_build_array(jsonb_build_object('product_id', cana, 'quantity', 3)));
  assert o.status = 'confirmed' and o.channel = 'takeaway' and o.payment_method = 'terminal', 'para llevar con datáfono';
  assert o.customer_name is null, 'sin nombre en caja es válido';
  select * into r from public.payments p where p.order_id = o.id;
  assert r.method = 'terminal' and r.tendered_cents is null and r.provider is null, 'pago datáfono';

  -- Errores
  begin perform public.create_counter_order('bar', 'card', jsonb_build_array(jsonb_build_object('product_id', cana, 'quantity', 1)));
        assert false, 'Stripe no vale en barra'; exception when raise_exception then null; end;
  begin perform public.create_counter_order('bar', 'cash', '[]');
        assert false, 'sin productos'; exception when raise_exception then null; end;
  begin perform public.create_counter_order('bar', 'cash', jsonb_build_array(jsonb_build_object('product_id', cana, 'quantity', 1)), null, 100);
        assert false, 'entregado menor que total'; exception when raise_exception then null; end;
  begin perform public.create_counter_order('bar', 'cash', jsonb_build_array(jsonb_build_object('product_id', cana, 'quantity', 0)));
        assert false, 'cantidad 0'; exception when raise_exception then null; end;

  -- Informes: origen y método
  select * into r from public.report_orders where channel = 'bar';
  assert r.table_number is null and r.total_cents = 950, 'report_orders incluye barra sin mesa';
  assert r.customer_name = 'Pepe', 'report_orders lleva el nombre';
  select sum(total_cents) - before_total as t, sum(cash_cents) - before_cash as c,
         sum(terminal_cents) as term, sum(bar_cents) as bar, sum(takeaway_cents) as tk, sum(table_cents) as tab,
         sum(card_cents) as card
    into r from public.report_daily;
  assert r.t = 1550 and r.c = 950 and r.term = 600 and r.bar = 950 and r.tk = 600, 'report_daily desglosa: ' || row_to_json(r)::text;
  assert r.tab + r.bar + r.tk = before_total + 1550, 'origen suma el total';
  select * into r from public.report_yearly; assert r.terminal_cents = 600 and r.bar_cents = 950, 'report_yearly';

  -- Impresión: el ticket dice el origen
  for job in select * from public.claim_print_jobs(20) loop
    if job.ticket ->> 'channel' = 'bar' then
      assert job.ticket ->> 'table_number' is null and job.ticket ->> 'payment_method' = 'cash'
             and job.ticket ->> 'customer_name' = 'Pepe', 'ticket de barra con nombre';
    end if;
    perform public.complete_print_job(job.job_id, true);
  end loop;

  -- Sentado en una mesa (persona que no usa el móvil): sale como "Mesa 1"
  o := public.create_counter_order('table', 'terminal',
         jsonb_build_array(jsonb_build_object('product_id', cana, 'quantity', 1)), null, null,
         (select id from public.tables where number = 1));
  assert o.status = 'confirmed' and o.table_id is not null and o.created_by is not null, 'mesa desde caja';
  select * into r from public.report_orders where order_id = o.id;
  assert r.table_number = 1 and r.from_till, 'report_orders: mesa 1 desde caja';
  begin perform public.create_counter_order('table', 'cash', jsonb_build_array(jsonb_build_object('product_id', cana, 'quantity', 1)));
        assert false, 'mesa sin table_id'; exception when raise_exception then null; end;
  begin perform public.create_counter_order('bar', 'cash', jsonb_build_array(jsonb_build_object('product_id', cana, 'quantity', 1)), null, null,
          (select id from public.tables where number = 1));
        assert false, 'barra con mesa'; exception when raise_exception then null; end;
  o := public.create_counter_order('takeaway', 'terminal',
         jsonb_build_array(jsonb_build_object('product_id', cana, 'quantity', 3)));

  -- Cocina -> listo -> entregado (mismo circuito que las mesas)
  perform public.set_order_status(o.id, 'ready');
  o := public.set_order_status(o.id, 'served');
  assert o.status = 'served', 'entregado';

  -- Un cajero no anula lo ya cobrado (igual que en mesa)
  begin perform public.cancel_order(o.id, 'x'); assert false, 'cajero no anula cobrado';
  exception when insufficient_privilege then null; end;
end $$;

-- La restricción de la tabla: mesa <-> table_id
reset role;
do $$ begin
  begin insert into public.orders (table_id, channel, payment_method, vat_rate) values (null, 'table', 'cash', 10);
        assert false, 'mesa sin table_id'; exception when check_violation then null; end;
end $$;

\echo 'OK: venta en barra / para llevar'
