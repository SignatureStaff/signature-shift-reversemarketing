-- Shift Matcher database, version 2. Applied by Gary in Lovable Cloud on 6 Nov 2026 (this file matches what was applied).
-- Adds: the sign-in access rule, admin role management, and JobAdder import columns.
-- No secrets in this file. Safe to run once; statements are idempotent where Postgres allows.

-- 1. People: keep the sign-in email on the access row, and let admins change roles.
alter table public.app_users add column if not exists email text;
create unique index if not exists app_users_email on public.app_users (lower(email));

drop policy if exists "admin manage roles" on public.app_users;
create policy "admin manage roles" on public.app_users
  for update using (public.is_admin()) with check (public.is_admin());

-- 2. Sign-in access rule. Only @signaturestaff.com.au addresses can create an account
--    (any other address is refused before the account exists). Each new account gets an
--    access row: Jack, Stacey (temp@) and Lorena (reception@) as admin + sender, everyone else as tester.
--    Admins change roles afterwards on the People page.
create or replace function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  addr text := lower(coalesce(new.email, ''));
begin
  if addr not like '%@signaturestaff.com.au' then
    raise exception 'Only Signature Staff accounts can sign in to Shift Matcher';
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
      when 'jack@signaturestaff.com.au' then array['admin', 'sender']
      when 'temp@signaturestaff.com.au' then array['admin', 'sender']
      when 'reception@signaturestaff.com.au' then array['admin', 'sender']
      else array['tester']
    end
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Anyone who signed up before this rule existed gets their row now (Signature Staff addresses only).
insert into public.app_users (user_id, name, email, roles)
select u.id,
  case lower(u.email)
    when 'temp@signaturestaff.com.au' then 'Stacey'
    when 'reception@signaturestaff.com.au' then 'Lorena'
    else initcap(split_part(lower(u.email), '@', 1))
  end,
  lower(u.email),
  case lower(u.email)
    when 'jack@signaturestaff.com.au' then array['admin', 'sender']
    when 'temp@signaturestaff.com.au' then array['admin', 'sender']
    when 'reception@signaturestaff.com.au' then array['admin', 'sender']
    else array['tester']
  end
from auth.users u
where lower(u.email) like '%@signaturestaff.com.au'
on conflict (user_id) do nothing;

-- 3. JobAdder import leads live in workers (source 'jobadder') with these extra fields.
--    Only the kept export columns are ever stored; Do Not Contact is never written.
alter table public.workers add column if not exists role_families text[] not null default '{}';
alter table public.workers add column if not exists lead jsonb;

-- 4. Settings used by the app since v1.
insert into public.app_settings (key, value) values
  ('demo_filled', '[]')
on conflict (key) do nothing;

-- 5. Unticking "Offered" removes the offer row (v1 allowed insert and update only).
drop policy if exists "invited delete" on public.offers;
create policy "invited delete" on public.offers for delete using (public.is_invited());
