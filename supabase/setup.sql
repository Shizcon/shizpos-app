-- ShizPOS on Supabase — one-time setup (project "shizpos").
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Safe to run again: every statement is idempotent and nothing is deleted.

create extension if not exists pgcrypto;

-- One row per signed-in account; holds the ShizPOS role read at sign-in.
create table if not exists public.shizpos_accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  name text not null default '',
  role text not null default 'Restaurant Owner'
    check (role in ('Super Admin', 'Restaurant Owner', 'Branch Manager',
                    'Cashier', 'Waiter', 'Kitchen Staff', 'Inventory Manager')),
  branch_id integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per data section (profile, tables, menuItems, orders, ...),
-- the section's records as jsonb. Written by signed-in staff devices.
create table if not exists public.shizpos_state (
  section text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

alter table public.shizpos_accounts enable row level security;
alter table public.shizpos_state enable row level security;

grant select, insert, update, delete on public.shizpos_accounts to authenticated;
grant select, insert, update, delete on public.shizpos_state to authenticated;
grant select on public.shizpos_state to anon;

-- The caller's ShizPOS role, without RLS recursion on the accounts table.
create or replace function public.shizpos_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.shizpos_accounts where id = auth.uid()
$$;
revoke all on function public.shizpos_role() from public;
grant execute on function public.shizpos_role() to authenticated;

-- Accounts: read your own record (owners/admins read all), create and
-- update only your own. Only owners/admins may change someone's role.
drop policy if exists "shizpos_accounts_select" on public.shizpos_accounts;
create policy "shizpos_accounts_select" on public.shizpos_accounts
  for select to authenticated
  using (id = auth.uid() or public.shizpos_role() in ('Super Admin', 'Restaurant Owner'));

drop policy if exists "shizpos_accounts_insert" on public.shizpos_accounts;
create policy "shizpos_accounts_insert" on public.shizpos_accounts
  for insert to authenticated
  with check (id = auth.uid());

drop policy if exists "shizpos_accounts_update" on public.shizpos_accounts;
create policy "shizpos_accounts_update" on public.shizpos_accounts
  for update to authenticated
  using (id = auth.uid() or public.shizpos_role() in ('Super Admin', 'Restaurant Owner'))
  with check (id = auth.uid() or public.shizpos_role() in ('Super Admin', 'Restaurant Owner'));

-- State: signed-in staff with a ShizPOS account read and write every
-- section. Guests (anon) may read only the public menu sections, so a
-- QR menu can load without an account; orders and money sections are
-- never readable without sign-in.
drop policy if exists "shizpos_state_staff_all" on public.shizpos_state;
create policy "shizpos_state_staff_all" on public.shizpos_state
  for all to authenticated
  using (public.shizpos_role() is not null)
  with check (public.shizpos_role() is not null);

drop policy if exists "shizpos_state_public_menu" on public.shizpos_state;
create policy "shizpos_state_public_menu" on public.shizpos_state
  for select to anon
  using (section in ('profile', 'branches', 'tables', 'categories', 'menuItems', 'promotions'));

-- Photos bucket (public menu pictures) + its policies: anyone may view,
-- only signed-in staff with a ShizPOS account may upload/replace/delete.
insert into storage.buckets (id, name, public)
values ('shizpos-photos', 'shizpos-photos', true)
on conflict (id) do update set public = true;

drop policy if exists "shizpos_photos_public_read" on storage.objects;
create policy "shizpos_photos_public_read" on storage.objects
  for select to public
  using (bucket_id = 'shizpos-photos');

drop policy if exists "shizpos_photos_staff_insert" on storage.objects;
create policy "shizpos_photos_staff_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'shizpos-photos' and public.shizpos_role() is not null);

drop policy if exists "shizpos_photos_staff_update" on storage.objects;
create policy "shizpos_photos_staff_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'shizpos-photos' and public.shizpos_role() is not null)
  with check (bucket_id = 'shizpos-photos' and public.shizpos_role() is not null);

drop policy if exists "shizpos_photos_staff_delete" on storage.objects;
create policy "shizpos_photos_staff_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'shizpos-photos' and public.shizpos_role() is not null);
