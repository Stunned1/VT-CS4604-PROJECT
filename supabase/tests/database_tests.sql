-- =====================================================================
-- rehab database test suite
--
-- Runs every test inside ONE transaction that is rolled back at the end,
-- so it never changes real data. Requires the seed data (supabase/seed.sql).
--
-- Run it with:   psql "$DATABASE_URL" -f supabase/tests/database_tests.sql
-- or paste it into the Supabase SQL editor / execute_sql.
-- The final SELECT lists every test with PASS/FAIL and the error raised.
--
-- Each test is pg_temp.check(name, run_as, sql, expected_sqlstate):
--   run_as   = NULL (database owner), 'anon', or the email of a test login
--   expected = 'OK' (must succeed) or a SQLSTATE regex such as '23514'
--     23514 check_violation / business rule   23505 unique_violation
--     23503 foreign_key_violation             23P01 exclusion_violation
--     42501 insufficient_privilege / RLS      P0001 failed assertion
-- =====================================================================

begin;

create temp table test_results (
  id        serial primary key,
  test_name text,
  run_as    text,
  expected  text,
  actual    text,
  passed    boolean,
  message   text
);

-- Switch the session to a test user the same way PostgREST does.
create function pg_temp.become(p_who text) returns void language plpgsql as $$
declare
  v_uid uuid;
begin
  if p_who = 'anon' then
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'set local role anon';
    return;
  end if;
  select id into v_uid from auth.users where email = p_who;
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_uid, 'email', p_who, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end;
$$;

create function pg_temp.check(p_name text, p_who text, p_sql text, p_expect text) returns void
language plpgsql as $$
declare
  v_state text := 'OK';
  v_msg   text := '';
begin
  if p_who is not null then
    perform pg_temp.become(p_who);
  end if;
  begin
    execute p_sql;
  exception when others then
    v_state := sqlstate;
    v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  insert into test_results (test_name, run_as, expected, actual, passed, message)
  values (p_name, coalesce(p_who, 'owner'), p_expect, v_state,
          case when p_expect = 'OK' then v_state = 'OK' else v_state ~ ('^(' || p_expect || ')$') end,
          v_msg);
end;
$$;

-- Throw-away logins (rolled back with everything else). The "imposter"
-- signed up with a staff email but never verified it.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at)
values
  ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'vet@rehab.example',       now()),
  ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'rehab@rehab.example',     now()),
  ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'volunteer@rehab.example', now()),
  ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'admin@rehab.example',     now()),
  ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'outsider@test.example',       now()),
  ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'd.brooks@rehab.example',  null)
on conflict do nothing;

-- =====================================================================
-- A. Domain / CHECK / key constraints
-- =====================================================================
select pg_temp.check('A01 species group must be in list', null,
  $q$insert into public.species (scientific_name, animal_group) values ('Quercus alba', 'Tree')$q$, '23514');
select pg_temp.check('A02 species scientific name unique', null,
  $q$insert into public.species (scientific_name, animal_group) values ('Strix varia', 'Bird')$q$, '23505');
select pg_temp.check('A03 GBIF key must be positive', null,
  $q$insert into public.species (scientific_name, animal_group, gbif_key) values ('Testus negativus', 'Other', -5)$q$, '23514');
select pg_temp.check('A04 animal sex must be M/F/U', null,
  $q$update public.animal set sex = 'X' where animal_id = 1002$q$, '23514');
select pg_temp.check('A05 age group must be in list', null,
  $q$update public.animal set age_group = 'Elderly' where animal_id = 1002$q$, '23514');
select pg_temp.check('A06 staff role must be in list', null,
  $q$insert into public.staff_member (first_name, last_name, role, email) values ('A', 'B', 'Janitor', 'ab@x.example')$q$, '23514');
select pg_temp.check('A07 staff email unique (case-insensitive)', null,
  $q$insert into public.staff_member (first_name, last_name, role, email) values ('A', 'B', 'Volunteer', 'VET@rehab.example')$q$, '23505');
select pg_temp.check('A08 staff email must look like an email', null,
  $q$insert into public.staff_member (first_name, last_name, role, email) values ('A', 'B', 'Volunteer', 'not-an-email')$q$, '23514');
select pg_temp.check('A09 enclosure capacity > 0', null,
  $q$insert into public.enclosure (enclosure_name, enclosure_type, location, capacity) values ('Box', 'Crate', 'Clinic', 0)$q$, '23514');
select pg_temp.check('A10 date found cannot be after intake', null,
  $q$update public.rescue_case set date_found = intake_date + 1 where case_id = 2$q$, '23514');
select pg_temp.check('A11 intake date cannot be in the future', null,
  $q$update public.rescue_case set intake_date = current_date + 1 where case_id = 18$q$, '23514');
select pg_temp.check('A12 one rescue case per animal', null,
  $q$insert into public.rescue_case (animal_id, found_location, rescue_reason, initial_condition) values (1002, 'x', 'x', 'x')$q$, '23505');
select pg_temp.check('A13 finder phone format', null,
  $q$update public.rescue_case set finder_phone = 'call me maybe' where case_id = 2$q$, '23514');
select pg_temp.check('A14 initial weight must be > 0', null,
  $q$update public.rescue_case set initial_weight_grams = 0 where case_id = 2$q$, '23514');
select pg_temp.check('A15 at most one outcome per case', null,
  $q$insert into public.outcome (case_id, outcome_type, outcome_location) values (1, 'Released', 'Somewhere')$q$, '23505');
select pg_temp.check('A16 outcome type must be in list', null,
  $q$insert into public.outcome (case_id, outcome_type) values (2, 'Escaped')$q$, '23514');
select pg_temp.check('A17 Released outcome needs a location', null,
  $q$insert into public.outcome (case_id, outcome_type) values (2, 'Released')$q$, '23514');
select pg_temp.check('A18 outcome cannot predate intake', null,
  $q$insert into public.outcome (case_id, outcome_type, outcome_date) values (2, 'Deceased', current_date - 100)$q$, '23514');
select pg_temp.check('A19 follow-up due date >= treatment date', null,
  $q$insert into public.treatment (animal_id, staff_id, treatment_type, follow_up_due_date) values (1002, 1, 'Exam', current_date - 1)$q$, '23514');
select pg_temp.check('A20 follow-up completed needs a due date', null,
  $q$insert into public.treatment (animal_id, staff_id, treatment_type, follow_up_completed_at) values (1002, 1, 'Exam', now())$q$, '23514');
select pg_temp.check('A21 treatment cannot predate intake', null,
  $q$insert into public.treatment (animal_id, staff_id, treatment_type, treatment_date) values (1018, 1, 'Exam', current_date - 30)$q$, '23514');
select pg_temp.check('A22 medication dose > 0', null,
  $q$insert into public.medication_plan (animal_id, medication_name, dose_amount, dose_unit, interval_hours) values (1002, 'Meloxicam', 0, 'mg', 24)$q$, '23514');
select pg_temp.check('A23 medication end after start', null,
  $q$insert into public.medication_plan (animal_id, medication_name, dose_amount, dose_unit, interval_hours, start_at, end_at) values (1002, 'Meloxicam', 1, 'mg', 24, now(), now() - interval '1 day')$q$, '23514');
select pg_temp.check('A24 feeding interval > 0', null,
  $q$insert into public.feeding_schedule (animal_id, food_type, amount, amount_unit, interval_hours) values (1002, 'Worms', 5, 'g', 0)$q$, '23514');
select pg_temp.check('A25 care end date >= assigned date', null,
  $q$update public.care_assignment set end_date = assigned_date - 1 where staff_id = 2 and animal_id = 1002$q$, '23514');
select pg_temp.check('A26 care assignment PK (staff, animal)', null,
  $q$insert into public.care_assignment (staff_id, animal_id) values (2, 1002)$q$, '23505');

-- =====================================================================
-- B. Referential integrity and cross-row rules (triggers)
-- =====================================================================
select pg_temp.check('B01 animal species must exist (FK)', null,
  $q$update public.animal set species_id = 9999 where animal_id = 1002$q$, '23503');
select pg_temp.check('B02 cannot delete a species still in use (FK)', null,
  $q$delete from public.species where species_id = 1$q$, '23503');
select pg_temp.check('B03 cannot delete staff with treatment history (FK)', null,
  $q$delete from public.staff_member where staff_id = 1$q$, '23503');
select pg_temp.check('B04 only one active housing assignment per animal', null,
  $q$insert into public.housing_assignment (animal_id, enclosure_id) values (1002, 6)$q$, '23505|23P01');
select pg_temp.check('B05 housing stays for one animal cannot overlap', null,
  $q$insert into public.housing_assignment (animal_id, enclosure_id, start_at, end_at) values (1002, 6, now() - interval '50 days', now() - interval '48 days')$q$, '23P01');
select pg_temp.check('B06 housing end must be after start', null,
  $q$insert into public.housing_assignment (animal_id, enclosure_id, start_at, end_at) values (1002, 6, now() - interval '200 days', now() - interval '201 days')$q$, '23514');
select pg_temp.check('B07 discharged animal cannot be re-housed', null,
  $q$insert into public.housing_assignment (animal_id, enclosure_id) values (1001, 1)$q$, '23514');
select pg_temp.check('B08 discharged animal cannot get a medication plan', null,
  $q$insert into public.medication_plan (animal_id, medication_name, dose_amount, dose_unit, interval_hours) values (1001, 'Meloxicam', 1, 'mg', 24)$q$, '23514');
select pg_temp.check('B09 cannot lower capacity below occupancy', null,
  $q$update public.enclosure set capacity = 2 where enclosure_name = 'Mammal Ward 1'$q$, '23514');
select pg_temp.check('B10 animal without case/housing rejected at commit (deferred)', null,
  $q$do $x$ begin
       insert into public.animal (species_id) values (1);
       set constraints public.animal_requires_case_and_housing immediate;
     end $x$$q$, '23514');
set constraints all deferred;

-- =====================================================================
-- C. Transactions (RPC functions)
--    move_animal checks the caller's staff role, so it runs as a signed-in
--    rehabilitator rather than the database owner.
-- =====================================================================
-- ICU Incubators: capacity 3, seeded with 2 animals.
select pg_temp.check('C01 create_intake creates species+animal+case+housing', null,
  $q$do $x$ declare v int; begin
       v := public.create_intake(p_found_location => 'Test trail', p_rescue_reason => 'Test', p_initial_condition => 'Test',
                                 p_enclosure_id => 7, p_scientific_name => 'Cardinalis cardinalis',
                                 p_common_name => 'Northern Cardinal', p_animal_group => 'Bird', p_gbif_key => 9310196);
       if not exists (select 1 from public.species where gbif_key = 9310196) then raise exception 'species missing'; end if;
       if not exists (select 1 from public.rescue_case where animal_id = v) then raise exception 'case missing'; end if;
       if not exists (select 1 from public.housing_assignment where animal_id = v and enclosure_id = 7 and end_at is null) then raise exception 'housing missing'; end if;
     end $x$$q$, 'OK');
select pg_temp.check('C02 create_intake into a full enclosure is rejected', null,
  $q$select public.create_intake(p_found_location => 'x', p_rescue_reason => 'x', p_initial_condition => 'x',
                                 p_enclosure_id => 7, p_species_id => 1)$q$, '23514');
select pg_temp.check('C03 failed intake leaves no partial rows (atomicity)', null,
  $q$do $x$ begin
       begin
         perform public.create_intake(p_found_location => 'ROLLBACK TEST', p_rescue_reason => 'x', p_initial_condition => 'x',
                                      p_enclosure_id => 7, p_scientific_name => 'Testus rollbackus', p_animal_group => 'Other');
       exception when others then null;
       end;
       if exists (select 1 from public.species where scientific_name = 'Testus rollbackus') then raise exception 'species leaked'; end if;
       if exists (select 1 from public.rescue_case where found_location = 'ROLLBACK TEST') then raise exception 'case leaked'; end if;
     end $x$$q$, 'OK');
select pg_temp.check('C04 create_intake reuses an existing species (by GBIF key)', null,
  $q$do $x$ declare n int; begin
       perform public.create_intake(p_found_location => 'x', p_rescue_reason => 'x', p_initial_condition => 'x',
                                    p_enclosure_id => 6, p_scientific_name => 'Turdus migratorius', p_gbif_key => 9510564);
       select count(*) into n from public.species where gbif_key = 9510564;
       if n <> 1 then raise exception 'expected 1 species row, got %', n; end if;
     end $x$$q$, 'OK');
select pg_temp.check('C05 move_animal closes old stay and opens new one', 'rehab@rehab.example',
  $q$do $x$ declare n int; begin
       perform public.move_animal(1002, 2);
       if not exists (select 1 from public.housing_assignment where animal_id = 1002 and enclosure_id = 2 and end_at is null) then raise exception 'not in new enclosure'; end if;
       if exists (select 1 from public.housing_assignment where animal_id = 1002 and enclosure_id = 4 and end_at is null) then raise exception 'old stay still open'; end if;
       select count(*) into n from public.housing_assignment where animal_id = 1002;
       if n <> 3 then raise exception 'expected 3 stays in history, got %', n; end if;
     end $x$$q$, 'OK');
select pg_temp.check('C06 move into a full enclosure is rejected', 'rehab@rehab.example',
  $q$select public.move_animal(1013, 7)$q$, '23514');
select pg_temp.check('C07 ...and the animal stays where it was', null,
  $q$do $x$ begin
       if not exists (select 1 from public.housing_assignment where animal_id = 1013 and enclosure_id = 4 and end_at is null)
       then raise exception 'animal lost its housing'; end if;
     end $x$$q$, 'OK');
select pg_temp.check('C08 record_outcome discharges the animal everywhere', null,
  $q$do $x$ begin
       perform public.record_outcome(13, 'Released', current_date, 'Pear Tree Rd wetland', 'Healed');
       if exists (select 1 from public.housing_assignment where animal_id = 1013 and end_at is null) then raise exception 'housing still open'; end if;
       if exists (select 1 from public.care_assignment where animal_id = 1013 and end_date is null) then raise exception 'caregiver still assigned'; end if;
       if exists (select 1 from public.medication_plan where animal_id = 1013 and (end_at is null or end_at > now())) then raise exception 'medication still active'; end if;
       if (select status from public.animal_overview where animal_id = 1013) <> 'Released' then raise exception 'status not Released'; end if;
     end $x$$q$, 'OK');
select pg_temp.check('C09 enclosure space is freed after discharge', null,
  $q$do $x$ begin
       -- Reptile Room A had 3 animals; C05 moved #1002 out and C08 discharged #1013.
       if (select occupied from public.enclosure_occupancy where enclosure_id = 4) <> 1 then raise exception 'occupancy not updated'; end if;
     end $x$$q$, 'OK');
select pg_temp.check('C10 assign_caregiver re-activates an ended assignment', null,
  $q$do $x$ begin
       update public.care_assignment set end_date = current_date where staff_id = 6 and animal_id = 1008;
       perform public.assign_caregiver(6, 1008);
       if not exists (select 1 from public.care_assignment where staff_id = 6 and animal_id = 1008 and end_date is null) then raise exception 'not re-activated'; end if;
     end $x$$q$, 'OK');

-- =====================================================================
-- D. Security: authentication, row-level security, privileges
-- =====================================================================
select pg_temp.check('D01 signed-out (anon) cannot read animals', 'anon',
  $q$select count(*) from public.animal$q$, '42501');
select pg_temp.check('D02 signed-out (anon) cannot call RPCs', 'anon',
  $q$select public.move_animal(1004, 2)$q$, '42501');
select pg_temp.check('D03 signed-in non-staff sees no rows', 'outsider@test.example',
  $q$do $x$ begin if (select count(*) from public.animal) <> 0 then raise exception 'outsider can see animals'; end if; end $x$$q$, 'OK');
select pg_temp.check('D04 unverified email cannot impersonate staff', 'd.brooks@rehab.example',
  $q$do $x$ begin if (select count(*) from public.animal) <> 0 then raise exception 'unverified user can see animals'; end if; end $x$$q$, 'OK');
select pg_temp.check('D05 volunteer can read animals', 'volunteer@rehab.example',
  $q$do $x$ begin if (select count(*) from public.animal_overview) < 20 then raise exception 'volunteer cannot read'; end if; end $x$$q$, 'OK');
select pg_temp.check('D06 volunteer cannot log a treatment', 'volunteer@rehab.example',
  $q$insert into public.treatment (animal_id, staff_id, treatment_type) values (1004, 3, 'Exam')$q$, '42501');
select pg_temp.check('D07 volunteer cannot do an intake', 'volunteer@rehab.example',
  $q$select public.create_intake(p_found_location => 'x', p_rescue_reason => 'x', p_initial_condition => 'x', p_enclosure_id => 6, p_species_id => 1)$q$, '42501');
select pg_temp.check('D08 volunteer cannot move animals', 'volunteer@rehab.example',
  $q$select public.move_animal(1004, 2)$q$, '42501');
select pg_temp.check('D09 finder phone hidden from direct SELECT', 'rehab@rehab.example',
  $q$select finder_phone from public.rescue_case$q$, '42501');
select pg_temp.check('D10 volunteer cannot read finder contact', 'volunteer@rehab.example',
  $q$select * from public.get_finder_contact(4)$q$, '42501');
select pg_temp.check('D11 rehabilitator can read finder contact', 'rehab@rehab.example',
  $q$do $x$ begin if (select finder_phone from public.get_finder_contact(4)) is null then raise exception 'no phone returned'; end if; end $x$$q$, 'OK');
select pg_temp.check('D12 rehabilitator cannot prescribe medication', 'rehab@rehab.example',
  $q$insert into public.medication_plan (animal_id, medication_name, dose_amount, dose_unit, interval_hours) values (1004, 'Meloxicam', 0.3, 'mg', 24)$q$, '42501');
select pg_temp.check('D13 veterinarian can prescribe medication', 'vet@rehab.example',
  $q$insert into public.medication_plan (animal_id, medication_name, dose_amount, dose_unit, interval_hours) values (1004, 'Meloxicam', 0.3, 'mg', 24)$q$, 'OK');
select pg_temp.check('D14 rehabilitator cannot log treatment under a vet''s name', 'rehab@rehab.example',
  $q$insert into public.treatment (animal_id, staff_id, treatment_type) values (1004, 1, 'Exam')$q$, '42501');
select pg_temp.check('D15 rehabilitator can log own treatment', 'rehab@rehab.example',
  $q$insert into public.treatment (animal_id, staff_id, treatment_type) values (1004, 2, 'Weight check')$q$, 'OK');
select pg_temp.check('D16 rehabilitator cannot record euthanasia', 'rehab@rehab.example',
  $q$select public.record_outcome(17, 'Euthanized')$q$, '42501');
select pg_temp.check('D17 veterinarian can record euthanasia', 'vet@rehab.example',
  $q$select public.record_outcome(17, 'Euthanized', current_date, null, 'Test')$q$, 'OK');
select pg_temp.check('D18 admin can add an enclosure', 'admin@rehab.example',
  $q$insert into public.enclosure (enclosure_name, enclosure_type, location, capacity) values ('Test Crate', 'Crate', 'Clinic', 1)$q$, 'OK');
select pg_temp.check('D19 rehabilitator cannot add an enclosure', 'rehab@rehab.example',
  $q$insert into public.enclosure (enclosure_name, enclosure_type, location, capacity) values ('Test Crate 2', 'Crate', 'Clinic', 1)$q$, '42501');
select pg_temp.check('D20 admin cannot log treatments', 'admin@rehab.example',
  $q$insert into public.treatment (animal_id, staff_id, treatment_type) values (1004, 4, 'Exam')$q$, '42501');
select pg_temp.check('D21 nobody can delete clinical history via the API', 'admin@rehab.example',
  $q$delete from public.treatment$q$, '42501');
select pg_temp.check('D22 non-admin update of staff roles has no effect', 'vet@rehab.example',
  $q$do $x$ begin
       update public.staff_member set role = 'Admin' where staff_id = 1;
       if (select role from public.staff_member where staff_id = 1) <> 'Veterinarian' then raise exception 'vet promoted self'; end if;
     end $x$$q$, 'OK');
select pg_temp.check('D23 current_staff() returns the signed-in staff member', 'rehab@rehab.example',
  $q$do $x$ begin if (select role from public.current_staff()) <> 'Rehabilitator' then raise exception 'wrong staff'; end if; end $x$$q$, 'OK');

-- =====================================================================
-- E. Clinician-set care status (migration 0005)
-- =====================================================================
select pg_temp.check('E01 rehabilitator can change status; who/when is stamped', 'rehab@rehab.example',
  $q$do $x$ begin
       update public.animal set care_status = 'Ready for Release' where animal_id = 1004;
       if (select care_status from public.animal where animal_id = 1004) <> 'Ready for Release' then raise exception 'not changed'; end if;
       if (select status_updated_by from public.animal where animal_id = 1004) is distinct from
          (select staff_id from public.staff_member where email = 'rehab@rehab.example') then raise exception 'not stamped'; end if;
     end $x$$q$, 'OK');
select pg_temp.check('E02 admin cannot change status', 'admin@rehab.example',
  $q$update public.animal set care_status = 'Critical' where animal_id = 1002$q$, '42501');
select pg_temp.check('E03 status must be in list', 'vet@rehab.example',
  $q$update public.animal set care_status = 'Sleeping' where animal_id = 1002$q$, '23514');
select pg_temp.check('E04 discharged animal status is frozen', 'vet@rehab.example',
  $q$update public.animal set care_status = 'Critical' where animal_id = 1001$q$, '23514');
select pg_temp.check('E05 volunteer status update has no effect (RLS)', 'volunteer@rehab.example',
  $q$do $x$ begin
       update public.animal set care_status = 'Critical' where animal_id = 1002;
       if (select care_status from public.animal where animal_id = 1002) <> 'In Treatment' then raise exception 'volunteer changed status'; end if;
     end $x$$q$, 'OK');
select pg_temp.check('E06 audit columns cannot be written directly', 'rehab@rehab.example',
  $q$update public.animal set status_updated_by = 1 where animal_id = 1004$q$, '42501');
select pg_temp.check('E07 overdue follow-up shows as needs_review flag', null,
  $q$do $x$ begin
       if not (select needs_review from public.animal_overview where animal_id = 1004) then raise exception 'flag missing'; end if;
       if (select status from public.animal_overview where animal_id = 1004) <> (select care_status from public.animal where animal_id = 1004) then raise exception 'status not care_status'; end if;
     end $x$$q$, 'OK');
select pg_temp.check('E08 intake can set an initial status', 'rehab@rehab.example',
  $q$do $x$ declare v int; begin
       v := public.create_intake(p_found_location => 'x', p_rescue_reason => 'x', p_initial_condition => 'x',
                                 p_enclosure_id => 6, p_species_id => 6, p_care_status => 'Critical');
       if (select care_status from public.animal where animal_id = v) <> 'Critical' then raise exception 'initial status not saved'; end if;
     end $x$$q$, 'OK');

-- =====================================================================
-- F. Manual review flag (migration 0006). Animal 1005 is in care with no follow-ups.
-- =====================================================================
select pg_temp.check('F01 rehabilitator can flag for review; who/when is stamped', 'rehab@rehab.example',
  $q$do $x$ begin
       update public.animal set review_requested = true, review_note = '  Not eating  ' where animal_id = 1005;
       if (select review_note from public.animal where animal_id = 1005) <> 'Not eating' then raise exception 'note not saved/trimmed'; end if;
       if (select review_requested_by from public.animal where animal_id = 1005) is distinct from
          (select staff_id from public.staff_member where email = 'rehab@rehab.example') then raise exception 'not stamped'; end if;
       if (select review_requested_at from public.animal where animal_id = 1005) is null then raise exception 'no timestamp'; end if;
     end $x$$q$, 'OK');
select pg_temp.check('F02 flagged animal shows as needs_review without an overdue follow-up', null,
  $q$do $x$ begin
       if not (select needs_review and review_requested and not follow_up_overdue
               from public.animal_overview where animal_id = 1005) then raise exception 'flag not in view'; end if;
       if (select review_requested_by_name from public.animal_overview where animal_id = 1005) is null then raise exception 'no name'; end if;
     end $x$$q$, 'OK');
select pg_temp.check('F03 mark reviewed clears flag, note and stamp', 'vet@rehab.example',
  $q$do $x$ begin
       update public.animal set review_requested = false where animal_id = 1005;
       if (select review_requested or review_note is not null or review_requested_at is not null or review_requested_by is not null
           from public.animal where animal_id = 1005) then raise exception 'not cleared'; end if;
       if (select needs_review from public.animal_overview where animal_id = 1005) then raise exception 'still needs review'; end if;
     end $x$$q$, 'OK');
select pg_temp.check('F04 admin cannot flag for review', 'admin@rehab.example',
  $q$update public.animal set review_requested = true where animal_id = 1005$q$, '42501');
select pg_temp.check('F05 volunteer flag has no effect (RLS)', 'volunteer@rehab.example',
  $q$do $x$ begin
       update public.animal set review_requested = true where animal_id = 1006;
       if (select review_requested from public.animal where animal_id = 1006) then raise exception 'volunteer flagged'; end if;
     end $x$$q$, 'OK');
select pg_temp.check('F06 discharged animal cannot be flagged', 'vet@rehab.example',
  $q$update public.animal set review_requested = true where animal_id = 1001$q$, '23514');
select pg_temp.check('F07 review audit columns cannot be written directly', 'rehab@rehab.example',
  $q$update public.animal set review_requested_by = 1 where animal_id = 1005$q$, '42501');
select pg_temp.check('F08 a note needs the flag', 'rehab@rehab.example',
  $q$do $x$ begin
       update public.animal set review_note = 'stray note' where animal_id = 1006;
       if (select review_note from public.animal where animal_id = 1006) is not null then raise exception 'note without flag kept'; end if;
     end $x$$q$, 'OK');
select pg_temp.check('F09 overdue follow-up still flags on its own', null,
  $q$do $x$ begin
       if not (select needs_review and follow_up_overdue and not review_requested
               from public.animal_overview where animal_id = 1004) then raise exception 'overdue reason missing'; end if;
     end $x$$q$, 'OK');

-- =====================================================================
-- Results
-- =====================================================================
select
  case when passed then 'PASS' else 'FAIL' end as result,
  test_name,
  run_as,
  expected,
  actual,
  left(message, 120) as message
from test_results
order by id;

rollback;
