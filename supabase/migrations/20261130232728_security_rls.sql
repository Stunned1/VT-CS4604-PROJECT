-- =====================================================================
-- Migration 0003: authentication mapping, role-based row-level security,
-- and least-privilege grants.
--
-- Model: every person who signs in through Supabase Auth is matched to a
-- staff_member row by *verified* email. Their staff role decides what
-- they may do:
--
--   action                                  Admin  Vet  Rehab  Volunteer
--   read operational data                     x     x     x       x
--   manage staff, enclosures, species edits   x
--   intake, move animal, assign caregivers    x     x     x
--   treatments, feeding schedules                   x     x
--   medication plans (prescribe)                    x
--   record outcome                                  x     x
--   record outcome = 'Euthanized'                   x
--   read finder name / phone                  x     x     x
--
-- Anonymous (signed-out) requests get no access to any table.
-- =====================================================================

grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------
-- Identity helpers. SECURITY DEFINER so they can read auth.users and
-- staff_member without recursing through RLS. Only accounts whose email
-- has been confirmed are recognized, so nobody can claim a staff
-- identity just by signing up with someone else's address.
-- ---------------------------------------------------------------------
create or replace function private.current_staff_id()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select s.staff_id
  from public.staff_member s
  join auth.users u on lower(u.email) = lower(s.email)
  where u.id = auth.uid()
    and u.email_confirmed_at is not null
$$;

create or replace function private.current_staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.role
  from public.staff_member s
  where s.staff_id = private.current_staff_id()
$$;

create or replace function private.has_role(variadic p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.current_staff_role() = any (p_roles), false)
$$;

create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.current_staff_id() is not null
$$;

revoke all on all functions in schema private from public;
grant execute on function
  private.current_staff_id(),
  private.current_staff_role(),
  private.has_role(text[]),
  private.is_staff()
to authenticated;

-- ---------------------------------------------------------------------
-- Grants: nothing for anon; authenticated gets table privileges that
-- RLS then narrows row by row. Clinical history is never deleted
-- through the API (audit trail), so DELETE is only granted where an
-- admin may legitimately remove reference data.
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke execute on functions from anon, public;

revoke all on all tables in schema public from authenticated;
grant select, insert, update on all tables in schema public to authenticated;
grant delete on public.species, public.enclosure, public.staff_member, public.care_assignment to authenticated;

-- Finder contact details are personal data about members of the public.
-- Column-level privileges hide them from every direct query; staff with
-- a need to know read them through public.get_finder_contact().
revoke select on public.rescue_case from authenticated;
grant select (case_id, animal_id, intake_date, date_found, found_location, rescue_reason,
              initial_condition, initial_weight_grams)
  on public.rescue_case to authenticated;

-- ---------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------
alter table public.species            enable row level security;
alter table public.animal             enable row level security;
alter table public.staff_member       enable row level security;
alter table public.enclosure          enable row level security;
alter table public.housing_assignment enable row level security;
alter table public.rescue_case        enable row level security;
alter table public.outcome            enable row level security;
alter table public.treatment          enable row level security;
alter table public.medication_plan    enable row level security;
alter table public.feeding_schedule   enable row level security;
alter table public.care_assignment    enable row level security;

-- Read access: any recognized staff member, every table.
-- "(select ...)" makes Postgres evaluate the helper once per query, not per row.
do $$
declare
  t text;
begin
  foreach t in array array['species', 'animal', 'staff_member', 'enclosure', 'housing_assignment',
                           'rescue_case', 'outcome', 'treatment', 'medication_plan',
                           'feeding_schedule', 'care_assignment']
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select private.is_staff()))',
      'staff can read ' || t, t);
  end loop;
end;
$$;

-- species: intake staff may add a species (from GBIF or manual entry);
-- only admins correct or remove one.
create policy "intake staff can add species" on public.species
  for insert to authenticated
  with check ((select private.has_role('Admin', 'Veterinarian', 'Rehabilitator')));
create policy "admins can edit species" on public.species
  for update to authenticated
  using ((select private.has_role('Admin')))
  with check ((select private.has_role('Admin')));
create policy "admins can delete species" on public.species
  for delete to authenticated
  using ((select private.has_role('Admin')));

-- animal
create policy "intake staff can add animals" on public.animal
  for insert to authenticated
  with check ((select private.has_role('Admin', 'Veterinarian', 'Rehabilitator')));
create policy "intake staff can edit animals" on public.animal
  for update to authenticated
  using ((select private.has_role('Admin', 'Veterinarian', 'Rehabilitator')))
  with check ((select private.has_role('Admin', 'Veterinarian', 'Rehabilitator')));

-- staff_member: admin-managed
create policy "admins can add staff" on public.staff_member
  for insert to authenticated
  with check ((select private.has_role('Admin')));
create policy "admins can edit staff" on public.staff_member
  for update to authenticated
  using ((select private.has_role('Admin')))
  with check ((select private.has_role('Admin')));
create policy "admins can delete staff" on public.staff_member
  for delete to authenticated
  using ((select private.has_role('Admin')) and staff_id <> (select private.current_staff_id()));

-- enclosure: admin-managed
create policy "admins can add enclosures" on public.enclosure
  for insert to authenticated
  with check ((select private.has_role('Admin')));
create policy "admins can edit enclosures" on public.enclosure
  for update to authenticated
  using ((select private.has_role('Admin')))
  with check ((select private.has_role('Admin')));
create policy "admins can delete enclosures" on public.enclosure
  for delete to authenticated
  using ((select private.has_role('Admin')));

-- housing_assignment
create policy "intake staff can house animals" on public.housing_assignment
  for insert to authenticated
  with check ((select private.has_role('Admin', 'Veterinarian', 'Rehabilitator')));
create policy "intake staff can end housing" on public.housing_assignment
  for update to authenticated
  using ((select private.has_role('Admin', 'Veterinarian', 'Rehabilitator')))
  with check ((select private.has_role('Admin', 'Veterinarian', 'Rehabilitator')));

-- rescue_case
create policy "intake staff can open cases" on public.rescue_case
  for insert to authenticated
  with check ((select private.has_role('Admin', 'Veterinarian', 'Rehabilitator')));
create policy "intake staff can edit cases" on public.rescue_case
  for update to authenticated
  using ((select private.has_role('Admin', 'Veterinarian', 'Rehabilitator')))
  with check ((select private.has_role('Admin', 'Veterinarian', 'Rehabilitator')));

-- outcome: clinical decision. Euthanasia may only be recorded by a vet.
create policy "clinical staff can record outcomes" on public.outcome
  for insert to authenticated
  with check (
    (select private.has_role('Veterinarian', 'Rehabilitator'))
    and (outcome_type <> 'Euthanized' or (select private.has_role('Veterinarian')))
  );
create policy "clinical staff can edit outcomes" on public.outcome
  for update to authenticated
  using ((select private.has_role('Veterinarian', 'Rehabilitator')))
  with check (
    (select private.has_role('Veterinarian', 'Rehabilitator'))
    and (outcome_type <> 'Euthanized' or (select private.has_role('Veterinarian')))
  );

-- treatment: logged by clinical staff, always under their own name.
create policy "clinical staff log own treatments" on public.treatment
  for insert to authenticated
  with check (
    (select private.has_role('Veterinarian', 'Rehabilitator'))
    and staff_id = (select private.current_staff_id())
  );
create policy "clinical staff can update treatments" on public.treatment
  for update to authenticated
  using ((select private.has_role('Veterinarian', 'Rehabilitator')))
  with check ((select private.has_role('Veterinarian', 'Rehabilitator')));

-- medication_plan: only vets prescribe; clinical staff may discontinue.
create policy "vets prescribe medication" on public.medication_plan
  for insert to authenticated
  with check ((select private.has_role('Veterinarian')));
create policy "clinical staff can update medication plans" on public.medication_plan
  for update to authenticated
  using ((select private.has_role('Veterinarian', 'Rehabilitator')))
  with check ((select private.has_role('Veterinarian', 'Rehabilitator')));

-- feeding_schedule
create policy "clinical staff manage feeding" on public.feeding_schedule
  for insert to authenticated
  with check ((select private.has_role('Veterinarian', 'Rehabilitator')));
create policy "clinical staff update feeding" on public.feeding_schedule
  for update to authenticated
  using ((select private.has_role('Veterinarian', 'Rehabilitator')))
  with check ((select private.has_role('Veterinarian', 'Rehabilitator')));

-- care_assignment
create policy "intake staff assign caregivers" on public.care_assignment
  for insert to authenticated
  with check ((select private.has_role('Admin', 'Veterinarian', 'Rehabilitator')));
create policy "intake staff update caregivers" on public.care_assignment
  for update to authenticated
  using ((select private.has_role('Admin', 'Veterinarian', 'Rehabilitator')))
  with check ((select private.has_role('Admin', 'Veterinarian', 'Rehabilitator')));
create policy "admins remove caregivers" on public.care_assignment
  for delete to authenticated
  using ((select private.has_role('Admin')));
