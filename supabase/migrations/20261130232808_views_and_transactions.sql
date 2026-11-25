-- =====================================================================
-- Migration 0004: reporting views and transactional RPC functions.
--
-- Views use security_invoker so the caller's row-level security still
-- applies. Every function body runs as one transaction: if any statement
-- fails (capacity full, bad date, permission denied, ...) every change it
-- already made is rolled back.
-- =====================================================================

-- ---------------------------------------------------------------------
-- VIEWS
-- ---------------------------------------------------------------------

-- One row per animal with its species, current enclosure, caregivers,
-- next follow-up and a derived status (used by Home and Animals pages).
create or replace view public.animal_overview
with (security_invoker = true) as
select
  a.animal_id,
  a.sex,
  a.age_group,
  a.identification_notes,
  s.species_id,
  s.scientific_name,
  s.common_name,
  s.animal_group,
  rc.case_id,
  rc.intake_date,
  e.enclosure_id,
  e.enclosure_name,
  o.outcome_type,
  o.outcome_date,
  (o.outcome_id is null) as in_care,
  cg.caregivers,
  fu.next_follow_up_date,
  case
    when o.outcome_id is not null then o.outcome_type
    when fu.overdue_count > 0     then 'Needs Review'
    when med.active_count > 0     then 'In Treatment'
    else 'Stable'
  end as status
from public.animal a
join public.species s       on s.species_id = a.species_id
join public.rescue_case rc  on rc.animal_id = a.animal_id
left join public.outcome o  on o.case_id = rc.case_id
left join public.housing_assignment ha on ha.animal_id = a.animal_id and ha.end_at is null
left join public.enclosure e on e.enclosure_id = ha.enclosure_id
left join lateral (
  select string_agg(sm.first_name || ' ' || sm.last_name, ', ' order by ca.assigned_date) as caregivers
  from public.care_assignment ca
  join public.staff_member sm on sm.staff_id = ca.staff_id
  where ca.animal_id = a.animal_id and ca.end_date is null
) cg on true
left join lateral (
  select min(t.follow_up_due_date) as next_follow_up_date,
         count(*) filter (where t.follow_up_due_date < current_date) as overdue_count
  from public.treatment t
  where t.animal_id = a.animal_id
    and t.follow_up_due_date is not null
    and t.follow_up_completed_at is null
) fu on true
left join lateral (
  select count(*) as active_count
  from public.medication_plan mp
  where mp.animal_id = a.animal_id
    and mp.start_at <= now()
    and (mp.end_at is null or mp.end_at > now())
) med on true;

-- Capacity, current occupancy and free space for each enclosure.
create or replace view public.enclosure_occupancy
with (security_invoker = true) as
select
  e.enclosure_id,
  e.enclosure_name,
  e.enclosure_type,
  e.location,
  e.capacity,
  coalesce(occ.occupied, 0)              as occupied,
  e.capacity - coalesce(occ.occupied, 0) as available,
  occ.occupants
from public.enclosure e
left join lateral (
  select count(*)::integer as occupied,
         string_agg(coalesce(s.common_name, s.scientific_name) || ' #' || a.animal_id, ', ' order by ha.start_at) as occupants
  from public.housing_assignment ha
  join public.animal a  on a.animal_id = ha.animal_id
  join public.species s on s.species_id = a.species_id
  where ha.enclosure_id = e.enclosure_id and ha.end_at is null
) occ on true;

-- Treatment follow-ups not yet completed, for animals still in care.
create or replace view public.upcoming_follow_ups
with (security_invoker = true) as
select
  t.treatment_id,
  t.animal_id,
  coalesce(s.common_name, s.scientific_name) as species_name,
  t.treatment_type,
  t.treatment_date,
  t.follow_up_due_date,
  (t.follow_up_due_date < current_date)       as is_overdue,
  sm.first_name || ' ' || sm.last_name        as staff_name
from public.treatment t
join public.animal a        on a.animal_id = t.animal_id
join public.species s       on s.species_id = a.species_id
join public.staff_member sm on sm.staff_id = t.staff_id
where t.follow_up_due_date is not null
  and t.follow_up_completed_at is null
  and not exists (
    select 1 from public.rescue_case rc
    join public.outcome o on o.case_id = rc.case_id
    where rc.animal_id = t.animal_id
  );

-- Workload per staff member.
create or replace view public.staff_workload
with (security_invoker = true) as
select
  sm.staff_id,
  sm.first_name,
  sm.last_name,
  sm.role,
  sm.email,
  (select count(*)::integer
     from public.care_assignment ca
     join public.rescue_case rc on rc.animal_id = ca.animal_id
     left join public.outcome o on o.case_id = rc.case_id
    where ca.staff_id = sm.staff_id and ca.end_date is null and o.outcome_id is null) as active_animals,
  (select count(*)::integer
     from public.treatment t
    where t.staff_id = sm.staff_id and t.treatment_date >= current_date - 30)      as treatments_last_30_days,
  (select max(t.treatment_date)
     from public.treatment t
    where t.staff_id = sm.staff_id)                                                  as last_treatment_date
from public.staff_member sm;

-- Outcome statistics by animal group (release rate, length of stay).
create or replace view public.outcome_summary
with (security_invoker = true) as
select
  s.animal_group,
  count(*)::integer                                                            as total_cases,
  count(o.outcome_id)::integer                                                 as closed_cases,
  count(*) filter (where o.outcome_type = 'Released')::integer                 as released,
  count(*) filter (where o.outcome_type = 'Transferred')::integer              as transferred,
  count(*) filter (where o.outcome_type in ('Deceased', 'Euthanized'))::integer as died,
  round(100.0 * count(*) filter (where o.outcome_type = 'Released')
        / nullif(count(o.outcome_id), 0), 1)                                   as release_rate_pct,
  round(avg(o.outcome_date - rc.intake_date), 1)                               as avg_days_in_care
from public.rescue_case rc
join public.animal a   on a.animal_id = rc.animal_id
join public.species s  on s.species_id = a.species_id
left join public.outcome o on o.case_id = rc.case_id
group by s.animal_group;

revoke all on public.animal_overview, public.enclosure_occupancy, public.upcoming_follow_ups,
              public.staff_workload, public.outcome_summary from anon, authenticated;
grant select on public.animal_overview, public.enclosure_occupancy, public.upcoming_follow_ups,
                public.staff_workload, public.outcome_summary to authenticated;

-- ---------------------------------------------------------------------
-- TRANSACTIONS (RPC functions, SECURITY INVOKER: RLS still applies)
-- ---------------------------------------------------------------------

-- T1. New rescue intake: species (reuse or create) + animal + rescue case
--     + first housing assignment (+ optional caregiver), all or nothing.
create or replace function public.create_intake(
  p_found_location       text,
  p_rescue_reason        text,
  p_initial_condition    text,
  p_enclosure_id         integer,
  p_species_id           integer default null,
  p_scientific_name      text    default null,
  p_common_name          text    default null,
  p_animal_group         text    default null,
  p_gbif_key             integer default null,
  p_sex                  text    default 'U',
  p_age_group            text    default 'Unknown',
  p_identification_notes text    default null,
  p_intake_date          date    default null,
  p_date_found           date    default null,
  p_initial_weight_grams numeric default null,
  p_finder_name          text    default null,
  p_finder_phone         text    default null,
  p_caregiver_staff_id   integer default null
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_species_id integer := p_species_id;
  v_sci_name   text    := nullif(btrim(p_scientific_name), '');
  v_animal_id  integer;
begin
  if v_species_id is null then
    if v_sci_name is null then
      raise exception 'A species is required (pick one from GBIF or enter a scientific name)'
        using errcode = '23502';
    end if;

    -- Reuse a species already in the catalog (by GBIF key or name).
    select species_id into v_species_id
    from public.species
    where (p_gbif_key is not null and gbif_key = p_gbif_key)
       or lower(scientific_name) = lower(v_sci_name)
    order by (gbif_key is not distinct from p_gbif_key) desc
    limit 1;

    if v_species_id is null then
      insert into public.species (scientific_name, common_name, animal_group, gbif_key)
      values (v_sci_name, nullif(btrim(p_common_name), ''), coalesce(p_animal_group, 'Other'), p_gbif_key)
      on conflict do nothing
      returning species_id into v_species_id;

      if v_species_id is null then
        -- A concurrent intake inserted the same species first; use it.
        select species_id into v_species_id
        from public.species
        where (p_gbif_key is not null and gbif_key = p_gbif_key)
           or lower(scientific_name) = lower(v_sci_name)
        limit 1;
      end if;
    end if;
  end if;

  insert into public.animal (species_id, sex, age_group, identification_notes)
  values (v_species_id,
          coalesce(nullif(p_sex, ''), 'U'),
          coalesce(nullif(p_age_group, ''), 'Unknown'),
          nullif(btrim(p_identification_notes), ''))
  returning animal_id into v_animal_id;

  insert into public.rescue_case (animal_id, intake_date, date_found, found_location, rescue_reason,
                                  initial_condition, initial_weight_grams, finder_name, finder_phone)
  values (v_animal_id,
          coalesce(p_intake_date, current_date),
          p_date_found,
          btrim(p_found_location),
          btrim(p_rescue_reason),
          btrim(p_initial_condition),
          p_initial_weight_grams,
          nullif(btrim(p_finder_name), ''),
          nullif(btrim(p_finder_phone), ''));

  -- Capacity is enforced by the housing_assignment_rules trigger.
  insert into public.housing_assignment (animal_id, enclosure_id)
  values (v_animal_id, p_enclosure_id);

  if p_caregiver_staff_id is not null then
    insert into public.care_assignment (staff_id, animal_id)
    values (p_caregiver_staff_id, v_animal_id);
  end if;

  return v_animal_id;
end;
$$;

-- T2. Move an animal: close the active housing assignment and open a new
--     one. If the destination is full, the old assignment stays open.
create or replace function public.move_animal(p_animal_id integer, p_enclosure_id integer)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_current public.housing_assignment%rowtype;
  v_new_id  integer;
begin
  if not private.has_role('Admin', 'Veterinarian', 'Rehabilitator') then
    raise exception 'Your role is not allowed to move animals' using errcode = '42501';
  end if;

  select * into v_current
  from public.housing_assignment
  where animal_id = p_animal_id and end_at is null
  for update;

  if not found then
    raise exception 'Animal % has no active housing assignment', p_animal_id using errcode = 'P0002';
  end if;
  if v_current.enclosure_id = p_enclosure_id then
    raise exception 'Animal % is already in that enclosure', p_animal_id using errcode = '22023';
  end if;

  update public.housing_assignment
  set end_at = now()
  where assignment_id = v_current.assignment_id;

  insert into public.housing_assignment (animal_id, enclosure_id, start_at)
  values (p_animal_id, p_enclosure_id, now())
  returning assignment_id into v_new_id;

  return v_new_id;
end;
$$;

-- T3. Record a final outcome and discharge the animal: close its housing,
--     end caregiver assignments, stop medication and feeding schedules.
create or replace function public.record_outcome(
  p_case_id          integer,
  p_outcome_type     text,
  p_outcome_date     date default null,
  p_outcome_location text default null,
  p_notes            text default null
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_animal_id  integer;
  v_date       date := coalesce(p_outcome_date, current_date);
  v_outcome_id integer;
begin
  select animal_id into v_animal_id from public.rescue_case where case_id = p_case_id;
  if not found then
    raise exception 'Rescue case % not found', p_case_id using errcode = 'P0002';
  end if;

  -- RLS: only Vet/Rehab may insert; only a Vet may record 'Euthanized'.
  insert into public.outcome (case_id, outcome_type, outcome_date, outcome_location, notes)
  values (p_case_id, p_outcome_type, v_date, nullif(btrim(p_outcome_location), ''), nullif(btrim(p_notes), ''))
  returning outcome_id into v_outcome_id;

  update public.housing_assignment
  set end_at = greatest(now(), start_at + interval '1 second')
  where animal_id = v_animal_id and end_at is null;

  update public.care_assignment
  set end_date = greatest(v_date, assigned_date)
  where animal_id = v_animal_id and end_date is null;

  update public.medication_plan
  set end_at = greatest(now(), start_at + interval '1 second')
  where animal_id = v_animal_id and (end_at is null or end_at > now());

  update public.feeding_schedule
  set end_at = greatest(now(), start_at + interval '1 second')
  where animal_id = v_animal_id and (end_at is null or end_at > now());

  return v_outcome_id;
end;
$$;

-- T4. Assign a caregiver (re-activates an ended assignment, since the
--     design keys CareAssignment on (StaffID, AnimalID)).
create or replace function public.assign_caregiver(p_staff_id integer, p_animal_id integer)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.care_assignment (staff_id, animal_id, assigned_date, end_date)
  values (p_staff_id, p_animal_id, current_date, null)
  on conflict (staff_id, animal_id) do update
    set assigned_date = current_date,
        end_date      = null
    where public.care_assignment.end_date is not null;
end;
$$;

-- The signed-in user's staff record (empty if the account is not staff).
create or replace function public.current_staff()
returns setof public.staff_member
language sql
stable
security invoker
set search_path = ''
as $$
  select * from public.staff_member where staff_id = private.current_staff_id()
$$;

-- Need-to-know access to finder contact details (hidden column-level).
create or replace function public.get_finder_contact(p_case_id integer)
returns table (finder_name text, finder_phone text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('Admin', 'Veterinarian', 'Rehabilitator') then
    raise exception 'Your role is not allowed to view finder contact details' using errcode = '42501';
  end if;
  return query
    select rc.finder_name::text, rc.finder_phone::text
    from public.rescue_case rc
    where rc.case_id = p_case_id;
end;
$$;

revoke all on function
  public.create_intake(text, text, text, integer, integer, text, text, text, integer, text, text, text, date, date, numeric, text, text, integer),
  public.move_animal(integer, integer),
  public.record_outcome(integer, text, date, text, text),
  public.assign_caregiver(integer, integer),
  public.current_staff(),
  public.get_finder_contact(integer)
from public, anon;

grant execute on function
  public.create_intake(text, text, text, integer, integer, text, text, text, integer, text, text, text, date, date, numeric, text, text, integer),
  public.move_animal(integer, integer),
  public.record_outcome(integer, text, date, text, text),
  public.assign_caregiver(integer, integer),
  public.current_staff(),
  public.get_finder_contact(integer)
to authenticated;
