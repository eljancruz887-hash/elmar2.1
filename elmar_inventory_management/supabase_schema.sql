-- Run this entire script in Supabase Dashboard > SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  sku text,
  category text,
  uom text not null default 'pcs',
  quantity integer not null default 0 check (quantity >= 0),
  reorder_level integer not null default 5 check (reorder_level >= 0),
  expiry_date date,
  expiry_na boolean not null default false,
  label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint expiry_choice_valid check (expiry_na = true or expiry_date is not null or expiry_date is null),
  constraint items_uom_valid check (uom in ('pcs','pack','box','roll','bottle','bar','tub','can','kg','sack','tray','liter','gal','jar'))
);

alter table public.items add column if not exists uom text not null default 'pcs';
alter table public.items drop constraint if exists items_uom_valid;
alter table public.items add constraint items_uom_valid
  check (uom in ('pcs','pack','box','roll','bottle','bar','tub','can','kg','sack','tray','liter','gal','jar'));

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  movement_type text not null check (movement_type in ('in','out')),
  quantity integer not null check (quantity > 0),
  uom text not null default 'pcs',
  movement_date date not null default current_date,
  expiry_date date,
  expiry_na boolean not null default false,
  department text,
  supplier_name text,
  sales_invoice text,
  notes text,
  created_at timestamptz not null default now(),
  constraint stock_movements_uom_valid check (uom in ('pcs','pack','box','roll','bottle','bar','tub','can','kg','sack','tray','liter','gal','jar'))
);

alter table public.stock_movements add column if not exists uom text;
update public.stock_movements as movement
set uom = item.uom
from public.items as item
where movement.item_id = item.id and movement.uom is null;
alter table public.stock_movements alter column uom set default 'pcs';
alter table public.stock_movements alter column uom set not null;
alter table public.stock_movements drop constraint if exists stock_movements_uom_valid;
alter table public.stock_movements add constraint stock_movements_uom_valid
  check (uom in ('pcs','pack','box','roll','bottle','bar','tub','can','kg','sack','tray','liter','gal','jar'));

alter table public.stock_movements add column if not exists expiry_date date;
alter table public.stock_movements add column if not exists expiry_na boolean not null default false;
alter table public.stock_movements add column if not exists department text;
alter table public.stock_movements add column if not exists supplier_name text;
alter table public.stock_movements add column if not exists sales_invoice text;
update public.stock_movements as movement
set department = item.category
from public.items as item
where movement.item_id = item.id and movement.department is null;

create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user' check (role in ('admin','user')),
  created_at timestamptz not null default now()
);

alter table public.user_roles enable row level security;
grant select, insert, update, delete on public.user_roles to authenticated;
revoke all on public.user_roles from public;
revoke all on public.user_roles from anon;

create or replace function public.is_inventory_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = 'admin'
  );
$$;

revoke all on function public.is_inventory_admin() from public;
grant execute on function public.is_inventory_admin() to authenticated;

create index if not exists items_user_id_idx on public.items(user_id);
create index if not exists stock_movements_user_id_idx on public.stock_movements(user_id);
create index if not exists stock_movements_item_id_idx on public.stock_movements(item_id);
create index if not exists stock_movements_department_date_idx on public.stock_movements(department, movement_date);

alter table public.items enable row level security;
alter table public.stock_movements enable row level security;

drop policy if exists "Users manage their own items" on public.items;
drop policy if exists "Authenticated users can view all items" on public.items;
create policy "Authenticated users can view all items" on public.items
for select to authenticated using (true);
drop policy if exists "Admins manage all items" on public.items;
create policy "Admins manage all items" on public.items
for all to authenticated using (public.is_inventory_admin()) with check (public.is_inventory_admin());

drop policy if exists "Users manage their own movements" on public.stock_movements;
drop policy if exists "Authenticated users can view all movements" on public.stock_movements;
create policy "Authenticated users can view all movements" on public.stock_movements
for select to authenticated using (true);
drop policy if exists "Admins manage all movements" on public.stock_movements;
create policy "Admins manage all movements" on public.stock_movements
for all to authenticated using (public.is_inventory_admin()) with check (public.is_inventory_admin());

drop policy if exists "Users read own or admin roles" on public.user_roles;
create policy "Users read own or admin roles" on public.user_roles
for select to authenticated using (user_id = auth.uid() or public.is_inventory_admin());
drop policy if exists "Admins manage user roles" on public.user_roles;
create policy "Admins manage user roles" on public.user_roles
for all to authenticated using (public.is_inventory_admin()) with check (public.is_inventory_admin());

create table if not exists public.gasoline_movements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  movement_type text not null check (movement_type in ('in','out')),
  liters numeric(10,2) not null check (liters > 0),
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists gasoline_movements_created_at_idx
  on public.gasoline_movements(created_at desc);

alter table public.gasoline_movements enable row level security;
grant select, insert on public.gasoline_movements to authenticated;
revoke update, delete on public.gasoline_movements from authenticated;
revoke all on public.gasoline_movements from anon;

drop policy if exists "Authenticated users can view gasoline history" on public.gasoline_movements;
create policy "Authenticated users can view gasoline history" on public.gasoline_movements
for select to authenticated using (true);
drop policy if exists "Admins manage gasoline history" on public.gasoline_movements;
drop policy if exists "Admins add gasoline history" on public.gasoline_movements;
create policy "Admins add gasoline history" on public.gasoline_movements
for insert to authenticated with check (public.is_inventory_admin() and user_id = auth.uid());

create or replace function public.validate_gasoline_tank_balance()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  current_level numeric(12,2);
  next_level numeric(12,2);
begin
  perform pg_advisory_xact_lock(23654, 1);
  select coalesce(sum(case when movement_type = 'in' then liters else -liters end), 0)
    into current_level
    from public.gasoline_movements;
  next_level := current_level + case when new.movement_type = 'in' then new.liters else -new.liters end;
  if next_level < 0 then
    raise exception 'Gasoline out cannot exceed the current tank level.';
  end if;
  if next_level > 6000 then
    raise exception 'The gasoline tank capacity is 6,000 liters.';
  end if;
  return new;
end;
$$;

revoke all on function public.validate_gasoline_tank_balance() from public;
drop trigger if exists validate_gasoline_tank_balance on public.gasoline_movements;
create trigger validate_gasoline_tank_balance
before insert on public.gasoline_movements
for each row execute function public.validate_gasoline_tank_balance();

create table if not exists public.delivery_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_name text not null check (length(trim(item_name)) > 0),
  quantity numeric(10,2) not null check (quantity > 0),
  uom text not null check (uom in ('pcs','pack','box','roll','bottle','bar','tub','can','kg','sack','tray','liter','gal','jar')),
  requested_date date not null,
  expected_delivery_date date not null check (expected_delivery_date >= requested_date),
  status text not null default 'requested',
  remaining_quantity numeric(10,2) not null default 0,
  incomplete_reason text,
  delivery_notes text,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.delivery_requests add column if not exists remaining_quantity numeric(10,2) not null default 0;
alter table public.delivery_requests add column if not exists incomplete_reason text;
alter table public.delivery_requests add column if not exists delivery_notes text;
update public.delivery_requests set remaining_quantity = quantity
  where status = 'requested' and remaining_quantity = 0;
alter table public.delivery_requests drop constraint if exists delivery_requests_remaining_quantity_check;
alter table public.delivery_requests add constraint delivery_requests_remaining_quantity_check
  check (remaining_quantity >= 0 and remaining_quantity <= quantity);
alter table public.delivery_requests drop constraint if exists delivery_requests_status_check;
alter table public.delivery_requests add constraint delivery_requests_status_check
  check (status in ('requested','incomplete','delivered'));
alter table public.delivery_requests drop constraint if exists delivery_requests_incomplete_reason_check;
alter table public.delivery_requests add constraint delivery_requests_incomplete_reason_check
  check (incomplete_reason is null or incomplete_reason in ('damaged','short','na','other','near_expiry','dented','wrong_brand','wrong_uom','burst','not_in_po','wrong_description'));

create index if not exists delivery_requests_expected_date_idx
  on public.delivery_requests(status, expected_delivery_date);

alter table public.delivery_requests enable row level security;
grant select, insert, update on public.delivery_requests to authenticated;
revoke delete on public.delivery_requests from authenticated;
revoke all on public.delivery_requests from anon;

drop policy if exists "Authenticated users can view delivery requests" on public.delivery_requests;
create policy "Authenticated users can view delivery requests" on public.delivery_requests
for select to authenticated using (true);
drop policy if exists "Admins add delivery requests" on public.delivery_requests;
create policy "Admins add delivery requests" on public.delivery_requests
for insert to authenticated with check (public.is_inventory_admin() and user_id = auth.uid());
drop policy if exists "Admins update delivery requests" on public.delivery_requests;
create policy "Admins update delivery requests" on public.delivery_requests
for update to authenticated using (public.is_inventory_admin()) with check (public.is_inventory_admin());
