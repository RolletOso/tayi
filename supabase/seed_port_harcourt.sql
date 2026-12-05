
with stop_seed(name, area, boarding_hint) as (
  values
    ('Mile 1 Park', 'Diobu', 'Main Mile 1 motor park'),
    ('Rumuokoro', 'Obio/Akpor', 'Rumuokoro roundabout'),
    ('Choba', 'Obio/Akpor', 'Choba junction'),
    ('UNIPORT Main Gate', 'Choba', 'University of Port Harcourt main gate'),
    ('Garrison', 'Port Harcourt', 'Garrison junction'),
    ('Rumuola', 'Obio/Akpor', 'Rumuola junction'),
    ('Artillery', 'Trans Amadi', 'Artillery junction'),
    ('Waterlines', 'Port Harcourt', 'Waterlines bus stop')
),
stop_insert as (
  insert into public.stops(name, area, boarding_hint, is_approved)
  select s.name, s.area, s.boarding_hint, true
  from stop_seed s
  where not exists (select 1 from public.stops x where lower(x.name)=lower(s.name))
  returning id, name
),
stop_rows as (
  select x.id, x.name
  from public.stops x join stop_seed s on lower(s.name)=lower(x.name)
),
place_seed(name, category, area, stop_name, walking_minutes, aliases) as (
  values
    ('Mile 1 Park', 'transport_hub', 'Diobu', 'Mile 1 Park', 0, array['Mile 1','Mile One','Mile 1 motor park']::text[]),
    ('Mile 1 Market', 'market', 'Diobu', 'Mile 1 Park', 3, array[]::text[]),
    ('Rumuokoro', 'transport_hub', 'Obio/Akpor', 'Rumuokoro', 0, array['Rumuokoro roundabout','Rumuokoro junction','Rumuokoro flyover']::text[]),
    ('Choba', 'other', 'Obio/Akpor', 'Choba', 0, array['Choba junction']::text[]),
    ('Choba Market', 'market', 'Obio/Akpor', 'Choba', 3, array[]::text[]),
    ('UNIPORT Main Gate', 'school', 'Choba', 'UNIPORT Main Gate', 0, array['UNIPORT','University of Port Harcourt','Uniport main gate']::text[]),
    ('Garrison', 'transport_hub', 'Port Harcourt', 'Garrison', 0, array['Garrison junction','Garrison bus stop']::text[]),
    ('Rumuola', 'transport_hub', 'Obio/Akpor', 'Rumuola', 0, array['Rumuola junction','Rumuola roundabout']::text[]),
    ('Artillery', 'transport_hub', 'Trans Amadi', 'Artillery', 0, array['Artillery junction','Trans Amadi']::text[]),
    ('Waterlines', 'transport_hub', 'Port Harcourt', 'Waterlines', 0, array['Waterlines bus stop','Waterlines junction']::text[])
),
place_insert as (
  insert into public.places(name, category, area, is_approved)
  select p.name, p.category, p.area, true
  from place_seed p
  where not exists (select 1 from public.places x where lower(x.name)=lower(p.name))
  returning id, name
),
place_rows as (
  select x.id, x.name
  from public.places x join place_seed p on lower(p.name)=lower(x.name)
),
alias_insert as (
  insert into public.place_aliases(place_id, alias)
  select pr.id, a.alias
  from place_seed ps
  join place_rows pr on pr.name=ps.name
  cross join lateral unnest(ps.aliases) as a(alias)
  where not exists (
    select 1 from public.place_aliases pa
    where pa.place_id=pr.id and lower(pa.alias)=lower(a.alias)
  )
  returning id
),
link_insert as (
  insert into public.place_stops(place_id, stop_id, walking_minutes)
  select pr.id, sr.id, ps.walking_minutes
  from place_seed ps
  join place_rows pr on pr.name=ps.name
  join stop_rows sr on sr.name=ps.stop_name
  on conflict (place_id, stop_id) do update
    set walking_minutes=excluded.walking_minutes
  returning place_id
),
route_seed(code, from_name, to_name, vehicle_name, heading, landmarks, min_minutes, max_minutes, min_fare, max_fare) as (
  values
    ('m1-rk','Mile 1 Park','Rumuokoro','Normal Bus','Rumuokoro / Choba',array['Mile 1 motor park','Rumuokoro roundabout']::text[],20,30,500::numeric,700::numeric),
    ('rk-choba','Rumuokoro','Choba','Coaster Bus','Choba',array['Rumuokoro roundabout','Choba junction']::text[],20,30,null::numeric,null::numeric),
    ('choba-uni','Choba','UNIPORT Main Gate','Keke (Tricycle)','UNIPORT',array['Choba junction','University main gate']::text[],8,12,200::numeric,300::numeric),
    ('m1-gar','Mile 1 Park','Garrison','Normal Bus','Garrison',array['Mile 1 Park','Garrison junction']::text[],15,25,300::numeric,500::numeric),
    ('gar-rum','Garrison','Rumuola','Keke Bus','Rumuola',array['Garrison junction','Rumuola junction']::text[],10,15,200::numeric,300::numeric),
    ('rum-rk','Rumuola','Rumuokoro','Keke (Tricycle)','Rumuokoro',array['Rumuola junction','Rumuokoro roundabout']::text[],8,12,150::numeric,250::numeric),
    ('gar-water','Garrison','Waterlines','Keke (Tricycle)','Waterlines',array['Garrison junction','Waterlines']::text[],10,16,null::numeric,null::numeric),
    ('water-rum','Waterlines','Rumuola','Normal Bus','Rumuola',array['Waterlines','Rumuola junction']::text[],12,18,250::numeric,400::numeric),
    ('rum-art','Rumuola','Artillery','Keke Bus','Artillery / Trans Amadi',array['Rumuola junction','Artillery junction']::text[],12,20,250::numeric,400::numeric)
),
leg_insert as (
  insert into public.legs(from_stop_id, to_stop_id, vehicle_type_id, heading, landmarks, min_minutes, max_minutes, is_approved)
  select fs.id, ts.id, vt.id, rs.heading, rs.landmarks, rs.min_minutes, rs.max_minutes, true
  from route_seed rs
  join stop_rows fs on fs.name=rs.from_name
  join stop_rows ts on ts.name=rs.to_name
  join public.vehicle_types vt on vt.name=rs.vehicle_name
  where not exists (
    select 1 from public.legs existing
    where existing.from_stop_id=fs.id
      and existing.to_stop_id=ts.id
      and existing.vehicle_type_id=vt.id
      and coalesce(existing.heading,'')=coalesce(rs.heading,'')
  )
  returning id, from_stop_id, to_stop_id, vehicle_type_id
),
leg_rows as (
  select l.id, l.from_stop_id, l.to_stop_id, l.vehicle_type_id, rs.min_fare, rs.max_fare
  from route_seed rs
  join stop_rows fs on fs.name=rs.from_name
  join stop_rows ts on ts.name=rs.to_name
  join public.vehicle_types vt on vt.name=rs.vehicle_name
  join public.legs l
    on l.from_stop_id=fs.id
   and l.to_stop_id=ts.id
   and l.vehicle_type_id=vt.id
   and coalesce(l.heading,'')=coalesce(rs.heading,'')
),
fare_insert as (
  insert into public.fares(leg_id, vehicle_type_id, fare_type, min_amount, max_amount, currency, recent_report_count, is_approved)
  select lr.id, lr.vehicle_type_id, 'shared_seat', lr.min_fare, lr.max_fare, 'NGN', 0, true
  from leg_rows lr
  where lr.min_fare is not null and lr.max_fare is not null
  on conflict (leg_id, vehicle_type_id, fare_type) do nothing
  returning id
)
select jsonb_build_object(
  'seeded', true,
  'places', (select count(*) from public.places),
  'approved_places', (select count(*) from public.places where is_approved),
  'stops', (select count(*) from public.stops),
  'approved_stops', (select count(*) from public.stops where is_approved),
  'place_stop_links', (select count(*) from public.place_stops),
  'approved_legs', (select count(*) from public.legs where is_approved),
  'approved_fares', (select count(*) from public.fares where is_approved),
  'aliases_added', (select count(*) from alias_insert),
  'links_added_or_updated', (select count(*) from link_insert),
  'routes_added', (select count(*) from leg_insert),
  'fares_added', (select count(*) from fare_insert)
) as seed_result;
