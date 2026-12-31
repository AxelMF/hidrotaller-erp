-- Cotizaciones: se crean, se cobran y se convierten en factura con NCF.
create table public.quotes (
  id text primary key,
  quote_number text not null unique,
  client_id text not null references public.clients (id),
  client_name text not null default '',
  client_rnc text not null default '',
  client_address text not null default '',
  equipment_id text references public.equipment (id),
  ficha text not null default '',
  issue_date date not null,
  valid_until date not null,
  work_order_ids jsonb not null default '[]',
  items jsonb not null default '[]',
  discount_pct numeric(5, 2) not null default 0 check (discount_pct >= 0 and discount_pct < 100),
  itbis_rate numeric(6, 4) not null default 0.18,
  subtotal numeric(14, 2) not null default 0,
  discount numeric(14, 2) not null default 0,
  itbis numeric(14, 2) not null default 0,
  total numeric(14, 2) not null default 0,
  amount_paid numeric(14, 2) not null default 0,
  balance numeric(14, 2) not null default 0,
  payments jsonb not null default '[]',
  status text not null check (status in ('Pendiente', 'Aprobada', 'Rechazada', 'Facturada')),
  invoice_id text references public.invoices (id) deferrable initially deferred,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null default '',
  rev bigint not null default 1,
  check (amount_paid >= 0 and amount_paid <= total + 0.01),
  check ((status = 'Facturada') = (invoice_id is not null))
);
create index on public.quotes (client_id);
create index on public.quotes (equipment_id);
create index on public.quotes (invoice_id);

alter table public.invoices add column quote_id text references public.quotes (id);
create index on public.invoices (quote_id);
alter table public.settings add column bank_accounts text not null default '';

-- La última cotización hecha a mano fue la 00019.
insert into public.counters (id, value) values ('quotes', 19) on conflict (id) do nothing;

-- Una cotización facturada no se altera; solo se libera al anular su factura.
create function private.guard_quote() returns trigger language plpgsql set search_path = '' as $$
declare
  editable text[] := array['invoice_id', 'status', 'updated_at', 'rev'];
begin
  if old.invoice_id is not null and (to_jsonb(new) - editable) is distinct from (to_jsonb(old) - editable) then
    raise exception 'La cotización ya fue facturada y no se puede modificar' using errcode = '42501';
  end if;
  if old.invoice_id is not null and new.invoice_id is distinct from old.invoice_id
     and (new.invoice_id is not null or (select i.status from public.invoices i where i.id = old.invoice_id) <> 'Anulada') then
    raise exception 'Anule primero la factura de esta cotización' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger zz_bump_rev before update on public.quotes for each row execute function private.bump_rev();
create trigger guard_columns before update on public.quotes
  for each row execute function private.guard_columns('admin,operations', 'payments', 'amount_paid', 'balance', 'status', 'invoice_id', 'updated_at');
create trigger guard_quote before update on public.quotes
  for each row execute function private.guard_quote();

alter table public.quotes enable row level security;
revoke all on public.quotes from anon, authenticated;
grant select, insert, update, delete on public.quotes to authenticated, service_role;
create policy "leer" on public.quotes for select to authenticated
  using ((select private.app_role()) in ('admin', 'operations', 'accounting'));
create policy "crear" on public.quotes for insert to authenticated
  with check ((select private.app_role()) in ('admin', 'operations'));
create policy "editar" on public.quotes for update to authenticated
  using ((select private.app_role()) in ('admin', 'operations', 'accounting'))
  with check ((select private.app_role()) in ('admin', 'operations', 'accounting'));
create policy "borrar" on public.quotes for delete to authenticated
  using ((select private.app_role()) in ('admin', 'operations') and invoice_id is null and amount_paid = 0);

alter publication supabase_realtime add table public.quotes;

-- commit_tx también acepta la tabla quotes
do $$
declare
  src text := pg_get_functiondef('public.commit_tx(jsonb, jsonb)'::regprocedure);
  new_src text := replace(src, '''settings'', ''counters'']', '''settings'', ''counters'', ''quotes'']');
begin
  if new_src = src then raise exception 'commit_tx no tiene la lista de tablas esperada'; end if;
  execute new_src;
end $$;

-- Con datos reales ya no debe existir una función que borre todo.
drop function public.replace_all(jsonb);
