-- Repurpose to Signature Reverse Marketing. The old Shift Matcher tables stay in place
-- (dropping them would break the currently deployed app) but are deprecated and no
-- longer used by any code.
comment on table public.offers is 'DEPRECATED: Shift Matcher table, unused by Signature Reverse Marketing';
comment on table public.audit_flags is 'DEPRECATED: Shift Matcher table, unused by Signature Reverse Marketing';
comment on table public.clearances is 'DEPRECATED: Shift Matcher table, unused by Signature Reverse Marketing';
comment on table public.favourites is 'DEPRECATED: Shift Matcher table, unused by Signature Reverse Marketing';
comment on table public.bookings is 'DEPRECATED: Shift Matcher table, unused by Signature Reverse Marketing';
comment on table public.shifts is 'DEPRECATED: Shift Matcher table, unused by Signature Reverse Marketing';
comment on table public.workers is 'DEPRECATED: Shift Matcher table, unused by Signature Reverse Marketing';
comment on table public.sites is 'DEPRECATED: Shift Matcher table, unused by Signature Reverse Marketing';
comment on table public.jobadder_auth is 'DEPRECATED: Shift Matcher table, unused by Signature Reverse Marketing';
comment on table public.sync_runs is 'DEPRECATED: Shift Matcher table, unused by Signature Reverse Marketing';

-- Roles: sender/tester become recruiter (admins keep admin).
update public.app_users
set roles = (
  select array_agg(distinct case when r in ('sender', 'tester') then 'recruiter' else r end)
  from unnest(roles) as r
);

-- Sign-in access rule, updated for the new tool name and recruiter default role.
create or replace function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  addr text := lower(coalesce(new.email, ''));
begin
  if addr not like '%@signaturestaff.com.au' then
    raise exception 'Only Signature Staff accounts can sign in to Signature Reverse Marketing';
  end if;
  insert into public.app_users (user_id, name, email, roles)
  values (
    new.id,
    case addr
      when 'temp@signaturestaff.com.au' then 'Stacey'
      when 'reception@signaturestaff.com.au' then 'Lorena'
      else initcap(split_part(addr, '@', 1))
    end,
    addr,
    case addr
      when 'jack@signaturestaff.com.au' then array['admin', 'recruiter']
      when 'temp@signaturestaff.com.au' then array['admin', 'recruiter']
      when 'reception@signaturestaff.com.au' then array['admin', 'recruiter']
      else array['recruiter']
    end
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

-- Candidates: contact details are internal only, never exposed publicly.
create table public.candidates (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  surname text,
  phone text,
  email text,
  status text not null default 'active',
  resume_path text,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.candidates to authenticated;
grant all on public.candidates to service_role;
alter table public.candidates enable row level security;
create policy "invited read candidates" on public.candidates for select using (public.is_invited());
create policy "invited write candidates" on public.candidates for insert with check (public.is_invited());
create policy "invited update candidates" on public.candidates for update using (public.is_invited()) with check (public.is_invited());

-- The mandatory screened-and-authorised confirmation: who ticked it and when.
create table public.candidate_consents (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates(id) on delete cascade,
  confirmed_by uuid,
  confirmed_by_name text,
  confirmed_at timestamptz not null default now()
);
grant select, insert on public.candidate_consents to authenticated;
grant all on public.candidate_consents to service_role;
alter table public.candidate_consents enable row level security;
create policy "invited read consents" on public.candidate_consents for select using (public.is_invited());
create policy "invited write consents" on public.candidate_consents for insert with check (public.is_invited());

-- AI-extracted and recruiter-edited profile details.
create table public.candidate_profiles (
  candidate_id uuid primary key references public.candidates(id) on delete cascade,
  extracted jsonb,
  edited jsonb,
  summary text,
  generalised boolean not null default false,
  approved_at timestamptz,
  approved_by text
);
grant select, insert, update on public.candidate_profiles to authenticated;
grant all on public.candidate_profiles to service_role;
alter table public.candidate_profiles enable row level security;
create policy "invited read profiles" on public.candidate_profiles for select using (public.is_invited());
create policy "invited write profiles" on public.candidate_profiles for insert with check (public.is_invited());
create policy "invited update profiles" on public.candidate_profiles for update using (public.is_invited()) with check (public.is_invited());

-- The shareable anonymised profile: first name and summary only. Active links are
-- readable without sign-in; the token is an unguessable URL.
create table public.profile_links (
  candidate_id uuid primary key references public.candidates(id) on delete cascade,
  token text not null unique,
  first_name text not null,
  headline text,
  summary text not null,
  details jsonb,
  active boolean not null default false,
  activated_at timestamptz,
  deactivated_at timestamptz
);
grant select on public.profile_links to anon;
grant select, insert, update on public.profile_links to authenticated;
grant all on public.profile_links to service_role;
alter table public.profile_links enable row level security;
create policy "public read active links" on public.profile_links for select to anon using (active);
create policy "invited read links" on public.profile_links for select to authenticated using (public.is_invited());
create policy "invited write links" on public.profile_links for insert to authenticated with check (public.is_invited());
create policy "invited update links" on public.profile_links for update to authenticated using (public.is_invited()) with check (public.is_invited());

-- Employers found via Adzuna or added manually.
create table public.employers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  source text not null default 'manual',
  adzuna_job_id text,
  job_title text,
  location text,
  ad_url text,
  notes text,
  created_by uuid,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.employers to authenticated;
grant all on public.employers to service_role;
alter table public.employers enable row level security;
create policy "invited read employers" on public.employers for select using (public.is_invited());
create policy "invited write employers" on public.employers for insert with check (public.is_invited());
create policy "invited update employers" on public.employers for update using (public.is_invited()) with check (public.is_invited());

-- Candidate/employer pairs with fit score and outreach status.
create table public.matches (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates(id) on delete cascade,
  employer_id uuid not null references public.employers(id) on delete cascade,
  fit_score numeric,
  fit_reason text,
  status text not null default 'drafted',
  status_updated_by text,
  status_updated_at timestamptz,
  created_at timestamptz not null default now(),
  unique (candidate_id, employer_id)
);
grant select, insert, update, delete on public.matches to authenticated;
grant all on public.matches to service_role;
alter table public.matches enable row level security;
create policy "invited read matches" on public.matches for select using (public.is_invited());
create policy "invited write matches" on public.matches for insert with check (public.is_invited());
create policy "invited update matches" on public.matches for update using (public.is_invited()) with check (public.is_invited());

-- Copy-ready outreach email drafts, one per match.
create table public.outreach_drafts (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  subject text,
  body text,
  generated_at timestamptz not null default now(),
  edited_by text,
  edited_at timestamptz
);
grant select, insert, update, delete on public.outreach_drafts to authenticated;
grant all on public.outreach_drafts to service_role;
alter table public.outreach_drafts enable row level security;
create policy "invited read drafts" on public.outreach_drafts for select using (public.is_invited());
create policy "invited write drafts" on public.outreach_drafts for insert with check (public.is_invited());
create policy "invited update drafts" on public.outreach_drafts for update using (public.is_invited()) with check (public.is_invited());