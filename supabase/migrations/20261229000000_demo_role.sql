-- Rol "demo" (área de Ventas): valida credenciales pero NO ve ningún dato real.
-- Ninguna política lo menciona; la app lo envía al Modo Demo (datos de ejemplo en el navegador).
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'operations', 'accounting', 'demo', 'pending'));
