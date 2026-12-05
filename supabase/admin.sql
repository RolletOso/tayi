-- Tayi administrator access for the committed public schema.
-- Run once in the Supabase SQL Editor after the core schema migration.

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;
revoke all on public.admin_users from anon, authenticated;
grant select on public.admin_users to authenticated;

drop policy if exists "Admins read own membership" on public.admin_users;
create policy "Admins read own membership"
  on public.admin_users for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.is_tayi_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_tayi_admin() from public, anon, authenticated;
grant execute on function public.is_tayi_admin() to authenticated;

-- Admin users can manage city data; existing public read/submit policies remain in place.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'cities', 'vehicle_types', 'places', 'stops',
    'place_stops', 'legs', 'fares', 'reports'
  ] loop
    execute format('drop policy if exists "Tayi admins manage records" on public.%I', table_name);
    execute format(
      'create policy "Tayi admins manage records" on public.%I for all to authenticated using (public.is_tayi_admin()) with check (public.is_tayi_admin())',
      table_name
    );
  end loop;
end $$;

grant select, insert, update, delete on public.cities, public.vehicle_types,
  public.places, public.stops, public.place_stops, public.legs, public.fares,
  public.reports to authenticated;
