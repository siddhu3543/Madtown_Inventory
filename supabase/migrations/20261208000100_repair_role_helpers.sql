-- Repair (2026-12-08): "new row violates row-level security policy for table people" when an Admin adds a login.
-- Cause: a database where users.role was already changed to Admin/Staff but the helper functions behind the RLS
-- policies still tested for Owner/Manager. Re-asserting them is harmless on a correct database (idempotent).

create or replace function app.is_admin() returns boolean language sql stable as $$
  select coalesce(app.current_role() = 'Admin', false) $$;
create or replace function app.is_owner() returns boolean language sql stable as $$
  select app.is_admin() $$;
create or replace function app.is_manager() returns boolean language sql stable as $$
  select app.is_admin() $$;
create or replace function app.can_write_ops() returns boolean language sql stable as $$
  select coalesce(app.current_role() in ('Admin','Staff'), false) $$;

-- the policies Settings > Users > Add login depends on
drop policy if exists people_write on public.people;
create policy people_write on public.people for insert to authenticated with check (app.is_manager());
drop policy if exists people_update on public.people;
create policy people_update on public.people for update to authenticated using (app.is_manager()) with check (app.is_manager() and (not is_madtown or app.is_owner()));
drop policy if exists contacts_write on public.people_contacts;
create policy contacts_write on public.people_contacts for all to authenticated using (app.is_manager()) with check (app.is_manager());
drop policy if exists users_owner on public.users;
create policy users_owner on public.users for all to authenticated using (app.is_owner()) with check (app.is_owner());
