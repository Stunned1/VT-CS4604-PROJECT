-- =====================================================================
-- Migration 0005: clinician-set care status.
--
-- Until now "status" was derived (overdue follow-up -> Needs Review, active
-- medication -> In Treatment, else Stable), so staff could not record their
-- own judgement (e.g. Critical, Ready for Release). We now store it:
--   * animal.care_status: set by vets / rehabilitators while the animal is in care
--   * who changed it and when are stamped automatically (audit)
--   * once a case has an outcome, the outcome is the status and care_status is frozen
--   * "Needs Review" stays automatic (overdue follow-up) as a separate flag
-- =====================================================================

alter table public.animal
  add column care_status varchar(17) not null default 'Stable'
    constraint animal_care_status_check
    check (care_status in ('Critical', 'In Treatment', 'Stable', 'Ready for Release')),
  add column status_updated_at timestamptz,
  add column status_updated_by integer
    references public.staff_member (staff_id) on delete set null;

-- Only clinical staff may change status, never on a discharged animal, and
-- the audit columns are always set by the database, not the client.
create or replace function private.check_care_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.care_status is distinct from old.care_status then
    -- auth.uid() is null only for the database owner (migrations, seed data).
    if auth.uid() is not null and not private.has_role('Veterinarian', 'Rehabilitator') then
      raise exception 'Only veterinarians and rehabilitators can change an animal''s status'
        using errcode = '42501';
    end if;
    if exists (
      select 1 from public.rescue_case rc
      join public.outcome o on o.case_id = rc.case_id
      where rc.animal_id = new.animal_id
    ) then
      raise exception 'Animal % has been discharged; its outcome is its final status', new.animal_id
        using errcode = '23514';
    end if;
    new.status_updated_at := now();
    new.status_updated_by := private.current_staff_id();
  else
    new.status_updated_at := old.status_updated_at;
    new.status_updated_by := old.status_updated_by;
  end if;
  return new;
end;
$$;

create trigger animal_care_status_rules
  before update on public.animal
  for each row execute function private.check_care_status_change();

-- Column-level privileges: clients may not write the audit columns directly.
revoke insert, update on public.animal from authenticated;
grant insert (species_id, sex, age_group, identification_notes, care_status) on public.animal to authenticated;
grant update (species_id, sex, age_group, identification_notes, care_status) on public.animal to authenticated;

-- ---------------------------------------------------------------------
-- animal_overview: status = outcome if discharged, else the care status.
-- New columns are appended (CREATE OR REPLACE VIEW keeps existing ones).
-- ---------------------------------------------------------------------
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
  coalesce(o.outcome_type, a.care_status)::varchar as status,
  a.care_status,
  (o.outcome_id is null and fu.overdue_count > 0) as needs_review,
  a.status_updated_at,
  su.first_name || ' ' || su.last_name as status_updated_by_name
from public.animal a
join public.species s       on s.species_id = a.species_id
join public.rescue_case rc  on rc.animal_id = a.animal_id
left join public.outcome o  on o.case_id = rc.case_id
left join public.housing_assignment ha on ha.animal_id = a.animal_id and ha.end_at is null
left join public.enclosure e on e.enclosure_id = ha.enclosure_id
left join public.staff_member su on su.staff_id = a.status_updated_by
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
) fu on true;

-- ---------------------------------------------------------------------
-- create_intake gains an initial status (appended, defaults to Stable).
-- ---------------------------------------------------------------------
drop function public.create_intake(text, text, text, integer, integer, text, text, text, integer, text, text, text, date, date, numeric, text, text, integer);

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
  p_caregiver_staff_id   integer default null,
  p_care_status          text    default 'Stable'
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
        select species_id into v_species_id
        from public.species
        where (p_gbif_key is not null and gbif_key = p_gbif_key)
           or lower(scientific_name) = lower(v_sci_name)
        limit 1;
      end if;
    end if;
  end if;

  insert into public.animal (species_id, sex, age_group, identification_notes, care_status)
  values (v_species_id,
          coalesce(nullif(p_sex, ''), 'U'),
          coalesce(nullif(p_age_group, ''), 'Unknown'),
          nullif(btrim(p_identification_notes), ''),
          coalesce(nullif(p_care_status, ''), 'Stable'))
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

  insert into public.housing_assignment (animal_id, enclosure_id)
  values (v_animal_id, p_enclosure_id);

  if p_caregiver_staff_id is not null then
    insert into public.care_assignment (staff_id, animal_id)
    values (p_caregiver_staff_id, v_animal_id);
  end if;

  return v_animal_id;
end;
$$;

revoke all on function public.create_intake(text, text, text, integer, integer, text, text, text, integer, text, text, text, date, date, numeric, text, text, integer, text) from public, anon;
grant execute on function public.create_intake(text, text, text, integer, integer, text, text, text, integer, text, text, text, date, date, numeric, text, text, integer, text) to authenticated;
