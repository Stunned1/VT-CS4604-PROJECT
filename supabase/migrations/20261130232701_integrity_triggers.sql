-- =====================================================================
-- Migration 0002: business rules that a CHECK constraint cannot express
-- (they look at other rows or other tables), enforced with triggers.
--
-- Trigger functions live in the non-exposed "private" schema, run as
-- SECURITY DEFINER so they see every row regardless of row-level
-- security, and pin search_path to '' so they cannot be hijacked.
-- =====================================================================

create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------
-- R1. Enclosure capacity: active assignments may not exceed capacity.
--     The enclosure row is locked FOR UPDATE so two concurrent intakes
--     cannot both take the last free spot.
-- R2. No new active housing for an animal whose case already has an
--     outcome (it has left the center).
-- ---------------------------------------------------------------------
create or replace function private.check_housing_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_capacity  integer;
  v_name      text;
  v_occupied  integer;
begin
  -- Closed (historical) rows never consume space.
  if new.end_at is not null then
    return new;
  end if;

  -- Unchanged active row (e.g. editing nothing relevant): nothing to check.
  if tg_op = 'UPDATE' and old.end_at is null and old.enclosure_id = new.enclosure_id then
    return new;
  end if;

  if exists (
    select 1
    from public.rescue_case rc
    join public.outcome o on o.case_id = rc.case_id
    where rc.animal_id = new.animal_id
  ) then
    raise exception 'Animal % already has a final outcome and cannot be housed', new.animal_id
      using errcode = '23514', hint = 'Animals that were released, transferred or died cannot be given a new enclosure.';
  end if;

  select capacity, enclosure_name
    into v_capacity, v_name
  from public.enclosure
  where enclosure_id = new.enclosure_id
  for update;

  select count(*)
    into v_occupied
  from public.housing_assignment
  where enclosure_id = new.enclosure_id
    and end_at is null
    and assignment_id <> new.assignment_id;

  if v_occupied >= v_capacity then
    raise exception 'Enclosure "%" is full (% of % spaces used)', v_name, v_occupied, v_capacity
      using errcode = '23514', hint = 'Choose another enclosure or move an animal out first.';
  end if;

  return new;
end;
$$;

create trigger housing_assignment_rules
  before insert or update of enclosure_id, end_at on public.housing_assignment
  for each row execute function private.check_housing_assignment();

-- ---------------------------------------------------------------------
-- R3. An enclosure's capacity cannot be lowered below its occupancy.
-- ---------------------------------------------------------------------
create or replace function private.check_enclosure_capacity_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_occupied integer;
begin
  select count(*) into v_occupied
  from public.housing_assignment
  where enclosure_id = new.enclosure_id and end_at is null;

  if new.capacity < v_occupied then
    raise exception 'Capacity % is below current occupancy (%) of "%"', new.capacity, v_occupied, new.enclosure_name
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger enclosure_capacity_rules
  before update of capacity on public.enclosure
  for each row execute function private.check_enclosure_capacity_change();

-- ---------------------------------------------------------------------
-- R4. Total participation: every animal must have exactly one rescue
--     case and at least one housing assignment. Checked at COMMIT
--     (deferred) because all three rows are created in one transaction.
-- ---------------------------------------------------------------------
create or replace function private.check_animal_complete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.animal where animal_id = new.animal_id) then
    return null; -- row was removed later in the same transaction
  end if;
  if not exists (select 1 from public.rescue_case where animal_id = new.animal_id) then
    raise exception 'Animal % has no rescue case', new.animal_id
      using errcode = '23514', hint = 'Create animals through create_intake(), which records the case and housing together.';
  end if;
  if not exists (select 1 from public.housing_assignment where animal_id = new.animal_id) then
    raise exception 'Animal % has no housing assignment', new.animal_id
      using errcode = '23514', hint = 'Create animals through create_intake(), which records the case and housing together.';
  end if;
  return null;
end;
$$;

create constraint trigger animal_requires_case_and_housing
  after insert on public.animal
  deferrable initially deferred
  for each row execute function private.check_animal_complete();

-- ---------------------------------------------------------------------
-- R5. Date sanity across tables.
--   * intake date cannot be in the future
--   * outcome date must be on/after intake date and not in the future
--   * treatment date must be on/after the animal's intake date
-- ---------------------------------------------------------------------
create or replace function private.check_rescue_case_dates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.intake_date > current_date then
    raise exception 'Intake date % is in the future', new.intake_date using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger rescue_case_dates
  before insert or update of intake_date on public.rescue_case
  for each row execute function private.check_rescue_case_dates();

create or replace function private.check_outcome_dates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_intake date;
begin
  select intake_date into v_intake from public.rescue_case where case_id = new.case_id;
  if new.outcome_date < v_intake then
    raise exception 'Outcome date % is before intake date %', new.outcome_date, v_intake using errcode = '23514';
  end if;
  if new.outcome_date > current_date then
    raise exception 'Outcome date % is in the future', new.outcome_date using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger outcome_dates
  before insert or update of outcome_date, case_id on public.outcome
  for each row execute function private.check_outcome_dates();

create or replace function private.check_treatment_dates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_intake date;
begin
  select intake_date into v_intake from public.rescue_case where animal_id = new.animal_id;
  if v_intake is not null and new.treatment_date < v_intake then
    raise exception 'Treatment date % is before the animal''s intake date %', new.treatment_date, v_intake
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger treatment_dates
  before insert or update of treatment_date, animal_id on public.treatment
  for each row execute function private.check_treatment_dates();

-- ---------------------------------------------------------------------
-- R6. No new medication plans, feeding schedules or caregivers for an
--     animal that has already been discharged (has an outcome).
-- ---------------------------------------------------------------------
create or replace function private.require_animal_in_care()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.rescue_case rc
    join public.outcome o on o.case_id = rc.case_id
    where rc.animal_id = new.animal_id
  ) then
    raise exception 'Animal % has already been discharged (outcome recorded)', new.animal_id
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger medication_plan_animal_in_care
  before insert on public.medication_plan
  for each row execute function private.require_animal_in_care();

create trigger feeding_schedule_animal_in_care
  before insert on public.feeding_schedule
  for each row execute function private.require_animal_in_care();

create trigger care_assignment_animal_in_care
  before insert on public.care_assignment
  for each row execute function private.require_animal_in_care();
