-- Employer outreach: recruiter-maintained do-not-contact list (employers and people),
-- the decision-maker contact found for each employer match, and a per-search log of
-- how many results were excluded. Additive only.

create table public.candidate_do_not_contact (
 id uuid primary key default gen_random_uuid(),
 candidate_id uuid not null references public.candidates(id) on delete cascade,
 type text not null check (type in ('employer','person')),
 name text not null check (length(trim(name)) between 1 and 200),
 aliases text[] not null default '{}',
 email text,
 domain text,
 note text,
 created_by uuid,
 created_by_name text,
 created_at timestamptz not null default now()
);
create index candidate_do_not_contact_candidate_idx on public.candidate_do_not_contact(candidate_id);
grant select, insert, delete on public.candidate_do_not_contact to authenticated;
grant all on public.candidate_do_not_contact to service_role;
alter table public.candidate_do_not_contact enable row level security;
create policy "invited read do not contact" on public.candidate_do_not_contact for select to authenticated using (public.is_invited());
create policy "invited write do not contact" on public.candidate_do_not_contact for insert to authenticated with check (public.is_invited());
create policy "invited delete do not contact" on public.candidate_do_not_contact for delete to authenticated using (public.is_invited());

create table public.match_contacts (
 match_id uuid primary key references public.matches(id) on delete cascade,
 employer_url text,
 is_existing_client boolean not null default false,
 first_name text,
 last_name text,
 role text,
 email text check (email is null or email ~* '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$'),
 source_url text,
 verified_current boolean not null default false,
 personalisation_note text,
 personalisation_source_url text,
 review_flags text[] not null default '{}',
 updated_by text,
 updated_at timestamptz not null default now()
);
grant select, insert, update on public.match_contacts to authenticated;
grant all on public.match_contacts to service_role;
alter table public.match_contacts enable row level security;
create policy "invited read match contacts" on public.match_contacts for select to authenticated using (public.is_invited());
create policy "invited write match contacts" on public.match_contacts for insert to authenticated with check (public.is_invited());
create policy "invited update match contacts" on public.match_contacts for update to authenticated using (public.is_invited()) with check (public.is_invited());

create table public.employer_search_runs (
 id uuid primary key default gen_random_uuid(),
 candidate_id uuid not null references public.candidates(id) on delete cascade,
 employers_added integer not null default 0,
 needs_contact integer not null default 0,
 employers_excluded integer not null default 0,
 contacts_excluded integer not null default 0,
 claude_excluded integer not null default 0,
 created_by uuid,
 created_by_name text,
 created_at timestamptz not null default now()
);
create index employer_search_runs_candidate_idx on public.employer_search_runs(candidate_id, created_at desc);
grant select, insert on public.employer_search_runs to authenticated;
grant all on public.employer_search_runs to service_role;
alter table public.employer_search_runs enable row level security;
create policy "invited read search runs" on public.employer_search_runs for select to authenticated using (public.is_invited());
create policy "invited write search runs" on public.employer_search_runs for insert to authenticated with check (public.is_invited());

-- Defence in depth: the existing match trigger now also checks the recruiter's employer entries and aliases.
create or replace function public.registration_block_match() returns trigger language plpgsql set search_path=public as $$
declare employer text; banned text; company text;
begin
 select registration_normalise_company(name) into employer from employers where id=new.employer_id;
 for company in
 select jsonb_array_elements_text(
 case when jsonb_typeof(answers->'blockedCompanies')='array' then answers->'blockedCompanies'
 else to_jsonb(string_to_array(coalesce(answers->>'blockedCompanies',''),E'\n')) end)
 from candidate_registrations where candidate_id=new.candidate_id
 union all
 select unnest(array[d.name] || d.aliases) from candidate_do_not_contact d where d.candidate_id=new.candidate_id and d.type='employer'
 loop
 banned:=registration_normalise_company(company);
 if banned<>'' and employer<>'' and (position(' '||banned||' ' in ' '||employer||' ')>0 or position(' '||employer||' ' in ' '||banned||' ')>0) then
 raise exception 'Do not contact: this employer is excluded by the candidate';
 end if;
 end loop;
 return new;
end $$;

-- Defence in depth: a person on the list can never be saved as a match's contact.
create function public.outreach_block_contact() returns trigger language plpgsql set search_path=public as $$
declare cand uuid; full_name text;
begin
 select candidate_id into cand from matches where id=new.match_id;
 full_name := trim(regexp_replace(lower(coalesce(new.first_name,'')||' '||coalesce(new.last_name,'')),'[^a-z0-9]+',' ','g'));
 if exists (
 select 1 from candidate_do_not_contact d where d.candidate_id=cand and d.type='person' and (
 (new.email is not null and d.email is not null and lower(trim(d.email))=lower(trim(new.email)))
 or (full_name<>'' and exists (select 1 from unnest(array[d.name] || d.aliases) n where trim(regexp_replace(lower(n),'[^a-z0-9]+',' ','g'))=full_name))
 )) then
 raise exception 'Do not contact: this person is excluded for the candidate';
 end if;
 return new;
end $$;
create trigger outreach_block_contact before insert or update on public.match_contacts for each row execute function public.outreach_block_contact();
