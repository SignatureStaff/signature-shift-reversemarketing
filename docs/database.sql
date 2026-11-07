-- Shift Matcher database (spec: README "Data model"). NOT APPLIED YET.
-- Apply through Lovable Cloud when switching off demo mode. Row-level security is on
-- for every table: signed-in invited users read; admins write flags, clearances,
-- settings and venue regions; synced tables and jobadder_auth are written only by
-- backend functions (service role), which bypass RLS. No secrets in this file.

create table if not exists public.app_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  roles text[] not null default '{tester}' check (roles <@ array['admin', 'sender', 'tester'])
);

create or replace function public.is_invited() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_users where user_id = auth.uid())
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_users where user_id = auth.uid() and 'admin' = any (roles))
$$;

create table if not exists public.shifts (
  job_id text primary key,
  role text not null,
  classification_id text not null,
  client_id text not null,
  client_name text not null,
  site_id text not null,
  site_name text not null,
  site_postcode text,
  region text not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  needed int not null default 1,
  status text not null default 'UNFILLED',
  refreshed_at timestamptz not null default now()
);

create table if not exists public.sites (
  site_id text primary key,
  name text not null,
  postcode text,
  region text not null,
  region_set_by text
);

create table if not exists public.workers (
  worker_id text primary key,
  source text not null check (source in ('app', 'jobadder')),
  first_name text not null,
  last_name text not null,
  phone text,
  postcode text,
  suburb text,
  region text not null,
  status text,
  classification_ids text[] not null default '{}',
  rating numeric,
  onboarding_pct numeric,
  onboarding_steps text[] not null default '{}',
  refreshed_at timestamptz not null default now()
);

create table if not exists public.bookings (
  worker_id text not null,
  job_id text not null,
  client_id text not null,
  client_name text not null,
  site_id text,
  site_name text,
  classification_id text not null,
  role text,
  start_at timestamptz not null,
  end_at timestamptz not null,
  region text,
  primary key (job_id, worker_id)
);
create index if not exists bookings_worker_time on public.bookings (worker_id, start_at);

create table if not exists public.favourites (
  worker_id text not null,
  client_id text not null,
  primary key (worker_id, client_id)
);

create table if not exists public.audit_flags (
  id uuid primary key default gen_random_uuid(),
  worker_id text not null,
  issue text not null check (issue in ('NSW competency card', 'Victorian RSA', 'Unaccredited provider', 'Other')),
  note text,
  active boolean not null default true,
  flagged_by text,
  flagged_at timestamptz not null default now()
);

create table if not exists public.clearances (
  worker_id text primary key,
  ccc_cleared boolean not null default false,
  rsa_or_rmlv_expiry date,
  note text,
  updated_by text,
  updated_at timestamptz not null default now()
);

create table if not exists public.offers (
  id uuid primary key default gen_random_uuid(),
  job_id text not null,
  worker_id text not null,
  offered_by text,
  offered_at timestamptz not null default now(),
  status text not null default 'offered' check (status in ('offered', 'accepted', 'declined', 'lapsed'))
);

create table if not exists public.jobadder_auth (
  id int primary key default 1 check (id = 1),
  refresh_token text,
  updated_at timestamptz not null default now()
);

create table if not exists public.sync_runs (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('shifts', 'staff', 'jobadder')),
  started_at timestamptz not null,
  finished_at timestamptz,
  rows_read int not null default 0,
  ok boolean not null default false,
  error text
);

create table if not exists public.app_settings (
  key text primary key,
  value text not null
);

-- Row-level security
alter table public.app_users enable row level security;
alter table public.shifts enable row level security;
alter table public.sites enable row level security;
alter table public.workers enable row level security;
alter table public.bookings enable row level security;
alter table public.favourites enable row level security;
alter table public.audit_flags enable row level security;
alter table public.clearances enable row level security;
alter table public.offers enable row level security;
alter table public.jobadder_auth enable row level security; -- no policies: backend only
alter table public.sync_runs enable row level security;
alter table public.app_settings enable row level security;

create policy "invited read" on public.app_users for select using (public.is_invited());
create policy "invited read" on public.shifts for select using (public.is_invited());
create policy "invited read" on public.sites for select using (public.is_invited());
create policy "invited read" on public.workers for select using (public.is_invited());
create policy "invited read" on public.bookings for select using (public.is_invited());
create policy "invited read" on public.favourites for select using (public.is_invited());
create policy "invited read" on public.audit_flags for select using (public.is_invited());
create policy "invited read" on public.clearances for select using (public.is_invited());
create policy "invited read" on public.offers for select using (public.is_invited());
create policy "invited read" on public.sync_runs for select using (public.is_invited());
create policy "invited read" on public.app_settings for select using (public.is_invited());

create policy "admin write" on public.audit_flags for all using (public.is_admin()) with check (public.is_admin());
create policy "admin write" on public.clearances for all using (public.is_admin()) with check (public.is_admin());
create policy "admin write" on public.app_settings for all using (public.is_admin()) with check (public.is_admin());
create policy "admin write" on public.sites for all using (public.is_admin()) with check (public.is_admin());
-- Any invited user may tick Offered and mark an offer's outcome.
create policy "invited write" on public.offers for insert with check (public.is_invited());
create policy "invited update" on public.offers for update using (public.is_invited()) with check (public.is_invited());

-- Seed: known venue regions (business addresses only) and default settings.
insert into public.sites (site_id, name, postcode, region, region_set_by) values
  ('a1c082fc-2d60-494f-874e-a89645af6976', 'Eureka Holdings – Townsville Lakes Holiday Park', '4812', 'Townsville', 'seed'),
  ('f104e547-35e3-4744-ad43-8c0ac8575ab3', 'Arcadia Village Hotel', '4819', 'Townsville', 'seed'),
  ('5167cd93-638d-49a0-b3c7-361c205fb137', 'Sheraton Grand Mirage Port Douglas – Kitchen', '4877', 'Port Douglas', 'seed'),
  ('a0d2a7bd-aa78-43cc-b4ed-374dc18248b7', 'Pullman Cairns International – Kitchen', '4870', 'Cairns', 'seed'),
  ('d11bab13-17d3-436b-960e-e310faaea7af', 'NQ Exhibitions – 40th Birthday', '4870', 'Cairns', 'seed'),
  ('a29c168a-e67c-4a59-9b51-06c4cb80ce0d', 'Private bond clean – Oaks Resort Port Douglas', '4877', 'Port Douglas', 'seed')
on conflict (site_id) do nothing;

insert into public.app_settings (key, value) values
  ('min_gap_hours', '8'), ('max_paid_hours', '12'), ('max_span_hours', '16'),
  ('break_after_hours', '6'), ('break_minutes', '30'), ('split_across_venues', 'same_region'),
  ('offer_hold_hours', '24'), ('top_ready', '10'), ('pending_min_onboarding_pct', '100'),
  ('exclude_name_pattern', '\b(placeholder|test)\b'),
  ('jobadder_include_inactive', 'false'),
  ('mode_signature', 'demo'), ('mode_jobadder', 'off')
on conflict (key) do nothing;
