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
