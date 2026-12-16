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
