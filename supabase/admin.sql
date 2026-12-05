-- Tayi admin access policy for the LIVE database schema.
-- The existing migration already creates public.admin_users and RLS policies.
-- This script hardens the helper function by moving it out of the exposed public schema.
-- Safe to run after the initial Tayi schema and the tayi_admin_access migration.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_tayi_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = (select auth.uid())
  );
$$;

revoke all on function private.is_tayi_admin() from public, anon, authenticated;
grant execute on function private.is_tayi_admin() to authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'places', 'place_aliases', 'stops', 'place_stops',
    'vehicle_types', 'legs', 'fares', 'community_reports'
  ] loop
    execute format('drop policy if exists "Tayi admins manage records" on public.%I', table_name);
    execute format(
      'create policy "Tayi admins manage records" on public.%I for all to authenticated using (private.is_tayi_admin()) with check (private.is_tayi_admin())',
      table_name
    );
  end loop;
end $;

-- Remove the old exposed helper created by the first admin migration.
drop function if exists public.is_tayi_admin();

-- The dashboard performs reads, inserts, updates and deletes only while signed in.
grant select, insert, update, delete on public.places, public.place_aliases,
  public.stops, public.place_stops, public.vehicle_types, public.legs,
  public.fares, public.community_reports to authenticated;
