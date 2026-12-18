-- 2026-12-18: Employee ID login, forced first-login password change, and the Good/Average/Bad
-- condition set used at check-in. Additive and idempotent; no data is dropped.

-- ------------------------------------------------------------------ users: employee_id + must_change_password
alter table public.users add column if not exists employee_id text;
alter table public.users add column if not exists must_change_password boolean not null default false;

-- backfill an employee_id for any existing account from the local-part of its email, so nobody is locked out
update public.users
   set employee_id = upper(split_part(login_email, '@', 1))
 where employee_id is null;

-- going forward employee_id is required and unique (case-insensitive)
do $$
begin
  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'users_employee_id_uniq') then
    create unique index users_employee_id_uniq on public.users (lower(employee_id));
  end if;
end $$;

-- app.current_role() etc. look the account up by auth.uid(); employee_id is only how a person signs in.
-- A helper to resolve an employee_id to its login_email (used by the sign-in path).
create or replace function app.email_for_employee(p_emp text)
returns text language sql stable security definer set search_path = public as $$
  select login_email from public.users where lower(employee_id) = lower(p_emp) and active
$$;

-- ------------------------------------------------------------------ conditions: Good / Average / Bad
-- The check-in form offers exactly Good / Average / Bad. 'Average' is added. The existing
-- 'Bad condition' value is KEPT as-is in the database (workflow functions, the items_v flag
-- flag_bad_condition, and the importer all key off that exact string); the UI simply shows it
-- as "Bad". Renaming the stored value would ripple through all of those, so we don't.
insert into public.conditions(name, rank, enabled, source_note) values
  ('Average', 2, true, 'Check-in options Good/Average/Bad (2026-12-18)')
on conflict (name) do update set enabled = true, rank = excluded.rank;
-- the three the desk uses are enabled; the unused proposals stay off
update public.conditions set enabled = true  where name in ('Good','Average','Bad condition');
update public.conditions set enabled = false where name in ('New','Fair');

-- ------------------------------------------------------------------ photos always required (check-out AND check-in)
-- A photo is now mandatory for every check-out and every check-in, whatever the item type. The workflow functions
-- already fail with PHOTO_REQUIRED when the type flag is set and no photo is attached; turning the flags on for all
-- types (and by default for future ones) makes that apply everywhere.
alter table public.item_types alter column checkout_photo_required set default true;
alter table public.item_types alter column checkin_photo_required set default true;
update public.item_types set checkout_photo_required = true, checkin_photo_required = true;
