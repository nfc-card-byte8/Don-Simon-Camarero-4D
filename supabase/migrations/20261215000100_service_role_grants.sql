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
