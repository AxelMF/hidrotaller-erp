-- HidroTaller ERP — esquema inicial para Supabase (Postgres 17)
-- Los documentos anidados (repuestos, pagos, lecturas…) se guardan en columnas jsonb.
-- `rev` es la versión de cada fila: permite detectar cambios simultáneos en commit_tx().

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ───────────── Usuarios ─────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  display_name text not null default '',
  role text not null default 'pending' check (role in ('admin', 'operations', 'accounting', 'pending')),
  created_at timestamptz not null default now()
);

-- Todo usuario nuevo nace SIN acceso ('pending'); solo un admin le asigna rol.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, coalesce(new.email, ''), coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), new.email, 'Usuario'));
  return new;
end $$;
revoke all on function private.handle_new_user() from public;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Rol del usuario actual. SECURITY DEFINER para no recursar en las políticas de profiles.
create function private.app_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = (select auth.uid())
$$;
revoke all on function private.app_role() from public;
grant execute on function private.app_role() to authenticated;

-- ───────────── Tablas ─────────────
create table public.clients (
  id text primary key,
  name text not null,
  rnc_or_cedula text not null default '',
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  contact_name text not null default '',
  credit_days integer not null default 0 check (credit_days >= 0),
  ncf_type_default text not null default 'B02' check (ncf_type_default in ('B01', 'B02', 'B14', 'B15')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  rev bigint not null default 1
);

create table public.equipment (
  id text primary key,
  client_id text not null references public.clients (id),
  type text not null default '',
  brand text not null default '',
  model text not null default '',
  year integer,
  plate_or_serial text not null default '',
  ficha text not null default '',
  current_km numeric(12, 1) not null default 0,
  current_hours numeric(12, 1) not null default 0,
  last_updated_at timestamptz not null default now(),
  maintenance_rules jsonb not null default '[]',
  reading_history jsonb not null default '[]',
  notes text not null default '',
  created_at timestamptz not null default now(),
  rev bigint not null default 1
);

create table public.inventory (
  id text primary key,
  sku text not null default '',
  name text not null,
  category text not null default '',
  compatible_brands jsonb not null default '[]',
  unit text not null default 'und',
  stock numeric(14, 2) not null default 0,
  min_stock numeric(14, 2) not null default 0,
  cost numeric(14, 2) not null default 0,
  price numeric(14, 2) not null default 0,
  location text not null default '',
  rev bigint not null default 1
);

create table public.ncf_sequences (
  id text primary key,
  type text not null check (type in ('B01', 'B02', 'B14', 'B15')),
  prefix text not null,
  start_number integer not null,
  end_number integer not null,
  current_number integer not null,
  expiration_date date not null,
  active boolean not null default true,
  description text not null default '',
  created_at timestamptz not null default now(),
  rev bigint not null default 1,
  check (end_number >= start_number),
  check (current_number between start_number - 1 and end_number)
);

create table public.invoices (
  id text primary key,
  ncf text not null unique,
  ncf_type text not null check (ncf_type in ('B01', 'B02', 'B14', 'B15')),
  sequence_id text not null references public.ncf_sequences (id),
  client_id text not null references public.clients (id),
  client_name text not null default '',
  client_rnc text not null default '',
  issue_date date not null,
  due_date date not null,
  credit_days integer not null default 0,
  work_order_ids jsonb not null default '[]',
  items jsonb not null default '[]',
  subtotal numeric(14, 2) not null default 0,
  itbis numeric(14, 2) not null default 0,
  total numeric(14, 2) not null default 0,
  amount_paid numeric(14, 2) not null default 0,
  balance numeric(14, 2) not null default 0,
  status text not null check (status in ('Pendiente', 'Parcial', 'Pagada', 'Vencida', 'Anulada')),
  payments jsonb not null default '[]',
  notes text not null default '',
  created_at timestamptz not null default now(),
  created_by text not null default '',
  rev bigint not null default 1,
  check (amount_paid >= 0 and amount_paid <= total + 0.01)
);

create table public.work_orders (
  id text primary key,
  order_number text not null unique,
  client_id text not null references public.clients (id),
  equipment_id text not null references public.equipment (id),
  date date not null,
  technician text not null default '',
  status text not null check (status in ('En Proceso', 'Completado', 'Facturado')),
  recorded_km numeric(12, 1),
  recorded_hours numeric(12, 1),
  work_description text not null default '',
  findings text not null default '',
  urgency_level text not null default 'Baja' check (urgency_level in ('Baja', 'Media', 'Crítica')),
  recommendations text not null default '',
  observations text not null default '',
  parts_used jsonb not null default '[]',
  labor_cost numeric(14, 2) not null default 0,
  photos jsonb not null default '[]',
  performed_rule_ids jsonb not null default '[]',
  -- diferida: al facturar se actualiza la orden antes de insertar la factura
  invoice_id text references public.invoices (id) deferrable initially deferred,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null default '',
  rev bigint not null default 1
);

create table public.settings (
  id text primary key,
  name text not null default '',
  rnc text not null default '',
  address text not null default '',
  phone text not null default '',
  email text not null default '',
  logo_data_url text not null default '',
  logo_url text not null default '',
  itbis_rate numeric(6, 4) not null default 0.18,
  report_footer text not null default '',
  rev bigint not null default 1
);

create table public.counters (
  id text primary key,
  value integer not null default 0,
  rev bigint not null default 1
);
insert into public.counters (id, value) values ('workOrders', 0);

create index on public.equipment (client_id);
create index on public.work_orders (client_id);
create index on public.work_orders (equipment_id);
create index on public.work_orders (invoice_id);
create index on public.invoices (client_id);
create index on public.invoices (sequence_id);

-- ───────────── Triggers: versión y protección de campos ─────────────
create function private.bump_rev() returns trigger language plpgsql set search_path = '' as $$
begin
  new.rev := old.rev + 1;
  return new;
end $$;

-- Limita qué columnas puede cambiar un rol: TG_ARGV[0] = roles sin restricción, resto = columnas permitidas a los demás.
create function private.guard_columns() returns trigger language plpgsql set search_path = '' as $$
declare
  allowed text[] := tg_argv[1:tg_nargs - 1] || array['rev'];
begin
  if auth.uid() is null or private.app_role() = any (string_to_array(tg_argv[0], ',')) then
    return new;
  end if;
  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'Su rol no puede modificar esos campos' using errcode = '42501';
  end if;
  return new;
end $$;

-- Una factura emitida no se altera: solo pagos, saldo, estado y notas.
create function private.guard_invoice() returns trigger language plpgsql set search_path = '' as $$
declare
  editable text[] := array['payments', 'amount_paid', 'balance', 'status', 'notes', 'rev'];
begin
  if (to_jsonb(new) - editable) is distinct from (to_jsonb(old) - editable) then
    raise exception 'Una factura emitida no se puede modificar; anúlela y emita otra' using errcode = '42501';
  end if;
  if old.status = 'Anulada' and new.status <> 'Anulada' then
    raise exception 'Una factura anulada no se puede reactivar' using errcode = '42501';
  end if;
  if new.status = 'Anulada' and old.status <> 'Anulada' and auth.uid() is not null
     and private.app_role() not in ('admin', 'accounting') then
    raise exception 'Su rol no puede anular facturas' using errcode = '42501';
  end if;
  return new;
end $$;

-- Operaciones solo puede avanzar la secuencia de uno en uno (al facturar).
create function private.guard_sequence() returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and private.app_role() = 'operations' and new.current_number <> old.current_number + 1 then
    raise exception 'Su rol no puede ajustar secuencias NCF' using errcode = '42501';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['clients', 'equipment', 'inventory', 'ncf_sequences', 'invoices', 'work_orders', 'settings', 'counters'] loop
    execute format('create trigger zz_bump_rev before update on public.%I for each row execute function private.bump_rev()', t);
  end loop;
end $$;
create trigger guard_columns before update on public.work_orders
  for each row execute function private.guard_columns('admin,operations', 'status', 'invoice_id', 'updated_at');
create trigger guard_columns before update on public.inventory
  for each row execute function private.guard_columns('admin,operations', 'stock');
create trigger guard_columns before update on public.ncf_sequences
  for each row execute function private.guard_columns('admin,accounting', 'current_number');
create trigger guard_sequence before update on public.ncf_sequences
  for each row execute function private.guard_sequence();
create trigger guard_invoice before update on public.invoices
  for each row execute function private.guard_invoice();

-- ───────────── Permisos (RLS) ─────────────
do $$
declare t text;
begin
  foreach t in array array['profiles', 'clients', 'equipment', 'inventory', 'ncf_sequences', 'invoices', 'work_orders', 'settings', 'counters'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;
-- Los perfiles se crean por trigger y se borran con el usuario.
revoke insert, delete on public.profiles from authenticated;
revoke update on public.profiles from authenticated;
grant update (display_name, role) on public.profiles to authenticated;

create policy "leer perfiles" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.app_role()) in ('admin', 'operations', 'accounting'));
create policy "admin edita perfiles" on public.profiles for update to authenticated
  using ((select private.app_role()) = 'admin') with check ((select private.app_role()) = 'admin');

do $$
declare
  r record;
begin
  for r in
    select * from (values
      -- tabla,          leer,                            crear,                           editar,                          borrar
      ('clients',       'admin,operations,accounting', 'admin,operations,accounting', 'admin,operations,accounting', 'admin,operations'),
      ('equipment',     'admin,operations,accounting', 'admin,operations',            'admin,operations',            'admin,operations'),
      ('work_orders',   'admin,operations,accounting', 'admin,operations',            'admin,operations,accounting', 'admin,operations'),
      ('counters',      'admin,operations',            'admin,operations',            'admin,operations',            'admin'),
      ('inventory',     'admin,operations,accounting', 'admin,operations',            'admin,operations,accounting', 'admin,operations'),
      ('ncf_sequences', 'admin,operations,accounting', 'admin,accounting',            'admin,operations,accounting', 'admin,accounting'),
      ('invoices',      'admin,operations,accounting', 'admin,operations,accounting', 'admin,operations,accounting', 'admin'),
      ('settings',      'admin,operations,accounting', 'admin,accounting',            'admin,accounting',            'admin')
    ) as v (tbl, sel, ins, upd, del)
  loop
    execute format('create policy "leer" on public.%I for select to authenticated using ((select private.app_role()) = any (%L::text[]))', r.tbl, string_to_array(r.sel, ','));
    execute format('create policy "crear" on public.%I for insert to authenticated with check ((select private.app_role()) = any (%L::text[]))', r.tbl, string_to_array(r.ins, ','));
    execute format('create policy "editar" on public.%I for update to authenticated using ((select private.app_role()) = any (%L::text[])) with check ((select private.app_role()) = any (%L::text[]))', r.tbl, string_to_array(r.upd, ','), string_to_array(r.upd, ','));
    execute format('create policy "borrar" on public.%I for delete to authenticated using ((select private.app_role()) = any (%L::text[]))', r.tbl, string_to_array(r.del, ','));
  end loop;
end $$;

-- ───────────── Transacciones ─────────────
-- Aplica varias escrituras en una sola transacción, solo si las filas leídas no han cambiado.
--   p_reads:  [{ "t": tabla, "id": id, "rev": versión | null si no existía }]
--   p_writes: [{ "op": "set" | "update" | "remove", "t": tabla, "id": id, "data": {columna: valor} }]
-- SECURITY INVOKER: las políticas RLS del usuario se aplican a cada escritura.
-- Error PT409 = otro usuario modificó los datos; el cliente vuelve a intentarlo.
create function public.commit_tx(p_reads jsonb, p_writes jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  tables constant text[] := array['clients', 'equipment', 'inventory', 'ncf_sequences', 'invoices', 'work_orders', 'settings', 'counters'];
  r record;
  v_rev bigint;
  v_cols text;
  v_sets text;
  v_n integer;
begin
  for r in
    select x ->> 't' as t, x ->> 'id' as id, (x ->> 'rev')::bigint as rev
    from jsonb_array_elements(p_reads) as x order by 1, 2
  loop
    if not (r.t = any (tables)) then raise exception 'Tabla no permitida: %', r.t; end if;
    v_rev := null;
    execute format('select rev from public.%I where id = $1 for update', r.t) into v_rev using r.id;
    if v_rev is null and r.rev is not null then
      -- visible pero no bloqueable = el rol no puede editarla
      execute format('select rev from public.%I where id = $1', r.t) into v_rev using r.id;
      if v_rev is not null then raise exception 'Su rol no tiene permiso para esta operación' using errcode = '42501'; end if;
    end if;
    if v_rev is distinct from r.rev then
      raise exception 'Los datos cambiaron mientras se guardaban' using errcode = 'PT409';
    end if;
  end loop;

  for r in
    select x ->> 'op' as op, x ->> 't' as t, x ->> 'id' as id, x -> 'data' as data
    from jsonb_array_elements(p_writes) with ordinality as e (x, n) order by n
  loop
    if not (r.t = any (tables)) then raise exception 'Tabla no permitida: %', r.t; end if;
    if r.op = 'remove' then
      execute format('delete from public.%I where id = $1', r.t) using r.id;
    else
      select string_agg(format('%I', k), ', '), string_agg(format('%1$I = excluded.%1$I', k), ', ')
        into v_cols, v_sets
        from jsonb_object_keys(r.data) as k where k not in ('id', 'rev');
      if v_cols is null then continue; end if;
      if r.op = 'set' then
        execute format(
          'insert into public.%1$I (id, %2$s) select $1, %2$s from jsonb_populate_record(null::public.%1$I, $2) on conflict (id) do update set %3$s',
          r.t, v_cols, v_sets) using r.id, r.data;
      elsif r.op = 'update' then
        execute format(
          'update public.%1$I set (%2$s) = (select %2$s from jsonb_populate_record(null::public.%1$I, $2)) where id = $1',
          r.t, v_cols) using r.id, r.data;
      else
        raise exception 'Operación no válida: %', r.op;
      end if;
    end if;
    get diagnostics v_n = row_count;
    if v_n = 0 then raise exception 'Registro inexistente o sin permiso (%)', r.t using errcode = '42501'; end if;
  end loop;
end $$;
revoke all on function public.commit_tx(jsonb, jsonb) from public, anon;
grant execute on function public.commit_tx(jsonb, jsonb) to authenticated;

-- Reemplaza TODOS los datos (botón "Cargar / Resetear datos de prueba"). Solo admin.
--   p_data: { "tabla": [filas] }
create function public.replace_all(p_data jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  t text;
begin
  if private.app_role() is distinct from 'admin' then
    raise exception 'Solo el administrador puede restablecer los datos' using errcode = '42501';
  end if;
  foreach t in array array['invoices', 'work_orders', 'equipment', 'ncf_sequences', 'inventory', 'clients', 'settings', 'counters'] loop
    -- las órdenes referencian facturas con FK diferida, por eso este orden es válido
    execute format('delete from public.%I where id is not null', t);
  end loop;
  foreach t in array array['settings', 'counters', 'clients', 'equipment', 'inventory', 'ncf_sequences', 'work_orders', 'invoices'] loop
    execute format(
      'insert into public.%1$I select * from jsonb_populate_recordset(null::public.%1$I, (select coalesce(jsonb_agg(x || ''{"rev": 1}''), ''[]'') from jsonb_array_elements($1) as x))', t)
      using coalesce(p_data -> t, '[]'::jsonb);
  end loop;
end $$;
revoke all on function public.replace_all(jsonb) from public, anon;
grant execute on function public.replace_all(jsonb) to authenticated;

-- ───────────── Tiempo real ─────────────
alter publication supabase_realtime add table
  public.profiles, public.clients, public.equipment, public.inventory, public.ncf_sequences,
  public.invoices, public.work_orders, public.settings;

-- ───────────── Fotos (bucket privado; se muestran con enlaces firmados) ─────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

create policy "fotos leer" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (select private.app_role()) in ('admin', 'operations', 'accounting'));
create policy "fotos subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (select private.app_role()) in ('admin', 'operations'));
create policy "fotos reemplazar" on storage.objects for update to authenticated
  using (bucket_id = 'fotos' and (select private.app_role()) in ('admin', 'operations'))
  with check (bucket_id = 'fotos' and (select private.app_role()) in ('admin', 'operations'));
create policy "fotos borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (select private.app_role()) in ('admin', 'operations'));
