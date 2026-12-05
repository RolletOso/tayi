alter table public.legs add column if not exists trycycle_allowed boolean not null default true;
comment on column public.legs.trycycle_allowed is 'Whether Keke (Tricycle) services are permitted on this route. Set false for routes where tricycles are banned.';
