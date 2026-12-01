-- =====================================================================
-- Migration 0006: manual "Needs Review" flag.
--
-- Until now "Needs Review" was only automatic (an open follow-up is overdue).
-- Staff can now also flag an animal themselves, with a short note saying
-- what needs looking at:
--   * animal.review_requested + review_note: set and cleared by vets / rehabilitators
--   * who flagged it and when are stamped automatically (audit)
--   * clearing the flag ("Mark reviewed") also clears the note and the stamp
--   * a discharged animal cannot be flagged or unflagged
--   * animal_overview.needs_review = in care and (flagged or follow-up overdue)
-- =====================================================================

alter table public.animal
  add column review_requested boolean not null default false,
  add column review_note varchar(300),
  add column review_requested_at timestamptz,
  add column review_requested_by integer
    references public.staff_member (staff_id) on delete set null,
  add constraint animal_review_note_needs_flag
    check (review_requested or (review_note is null and review_requested_at is null));

create or replace function private.check_review_flag_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.review_requested is distinct from old.review_requested
     or new.review_note is distinct from old.review_note then
    -- auth.uid() is null only for the database owner (migrations, seed data).
    if auth.uid() is not null and not private.has_role('Veterinarian', 'Rehabilitator') then
      raise exception 'Only veterinarians and rehabilitators can flag an animal for review'
        using errcode = '42501';
    end if;
    if exists (
      select 1 from public.rescue_case rc
      join public.outcome o on o.case_id = rc.case_id
      where rc.animal_id = new.animal_id
    ) then
      raise exception 'Animal % has been discharged; it can no longer be flagged for review', new.animal_id
        using errcode = '23514';
    end if;
    if new.review_requested then
      new.review_note         := nullif(btrim(new.review_note), '');
      new.review_requested_at := now();
      new.review_requested_by := private.current_staff_id();
    else
      new.review_note         := null;
      new.review_requested_at := null;
      new.review_requested_by := null;
    end if;
  else
    new.review_requested_at := old.review_requested_at;
    new.review_requested_by := old.review_requested_by;
  end if;
  return new;
end;
$$;

create trigger animal_review_flag_rules
  before update on public.animal
  for each row execute function private.check_review_flag_change();

-- Clients may set the flag and note; the audit columns stay database-only.
grant update (review_requested, review_note) on public.animal to authenticated;

-- ---------------------------------------------------------------------
-- animal_overview: needs_review now covers both reasons; the reasons and
-- the flag's details are appended as new columns.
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
  (o.outcome_id is null and (a.review_requested or fu.overdue_count > 0)) as needs_review,
  a.status_updated_at,
  su.first_name || ' ' || su.last_name as status_updated_by_name,
  (o.outcome_id is null and a.review_requested) as review_requested,
  (o.outcome_id is null and fu.overdue_count > 0) as follow_up_overdue,
  a.review_note,
  a.review_requested_at,
  rv.first_name || ' ' || rv.last_name as review_requested_by_name
from public.animal a
join public.species s       on s.species_id = a.species_id
join public.rescue_case rc  on rc.animal_id = a.animal_id
left join public.outcome o  on o.case_id = rc.case_id
left join public.housing_assignment ha on ha.animal_id = a.animal_id and ha.end_at is null
left join public.enclosure e on e.enclosure_id = ha.enclosure_id
left join public.staff_member su on su.staff_id = a.status_updated_by
left join public.staff_member rv on rv.staff_id = a.review_requested_by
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
