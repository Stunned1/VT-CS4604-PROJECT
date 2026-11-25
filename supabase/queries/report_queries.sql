-- =====================================================================
-- WildTrack: example queries (read-only). Each answers a real question a
-- rehabilitation center asks. Several of them back views the app uses.
-- =====================================================================

-- Q1. Who is in care right now, where are they, and who looks after them?
--     (multi-table join + correlated aggregate; backs the Home page)
select a.animal_id,
       coalesce(s.common_name, s.scientific_name) as species,
       e.enclosure_name,
       rc.intake_date,
       current_date - rc.intake_date                as days_in_care,
       (select string_agg(sm.first_name || ' ' || sm.last_name, ', ')
          from care_assignment ca
          join staff_member sm on sm.staff_id = ca.staff_id
         where ca.animal_id = a.animal_id and ca.end_date is null) as caregivers
from animal a
join species s             on s.species_id = a.species_id
join rescue_case rc        on rc.animal_id = a.animal_id
join housing_assignment ha on ha.animal_id = a.animal_id and ha.end_at is null
join enclosure e           on e.enclosure_id = ha.enclosure_id
where not exists (select 1 from outcome o where o.case_id = rc.case_id)
order by rc.intake_date;

-- Q2. Enclosure occupancy and free space (outer join + GROUP BY).
--     Empty enclosures must still appear, hence LEFT JOIN.
select e.enclosure_name,
       e.capacity,
       count(ha.assignment_id)              as occupied,
       e.capacity - count(ha.assignment_id) as available,
       round(100.0 * count(ha.assignment_id) / e.capacity) as pct_full
from enclosure e
left join housing_assignment ha on ha.enclosure_id = e.enclosure_id and ha.end_at is null
group by e.enclosure_id
order by pct_full desc, e.enclosure_name;

-- Q3. Overdue and upcoming treatment follow-ups for animals still in care.
select t.follow_up_due_date,
       case when t.follow_up_due_date < current_date then 'OVERDUE' else 'upcoming' end as state,
       t.animal_id,
       coalesce(s.common_name, s.scientific_name) as species,
       t.treatment_type,
       sm.first_name || ' ' || sm.last_name       as logged_by
from treatment t
join animal a        on a.animal_id = t.animal_id
join species s       on s.species_id = a.species_id
join staff_member sm on sm.staff_id = t.staff_id
where t.follow_up_due_date is not null
  and t.follow_up_completed_at is null
  and t.animal_id not in (select rc.animal_id from rescue_case rc join outcome o on o.case_id = rc.case_id)
order by t.follow_up_due_date;

-- Q4. Medications due in the next 24 hours: expand each active plan into
--     dose times with generate_series (plans store a schedule, not doses).
select mp.animal_id,
       mp.medication_name,
       mp.dose_amount || ' ' || mp.dose_unit as dose,
       dose_time
from medication_plan mp
cross join lateral generate_series(mp.start_at, coalesce(mp.end_at, now() + interval '1 day'),
                                   make_interval(hours => mp.interval_hours)) as dose_time
where dose_time between now() and now() + interval '24 hours'
  and (mp.end_at is null or dose_time < mp.end_at)
order by dose_time, mp.animal_id;

-- Q5. Outcome statistics by animal group: release rate and length of stay
--     (conditional aggregation with FILTER; backs the Reports page).
select s.animal_group,
       count(*)                                                     as admissions,
       count(o.outcome_id)                                          as closed,
       count(*) filter (where o.outcome_type = 'Released')          as released,
       round(100.0 * count(*) filter (where o.outcome_type = 'Released')
             / nullif(count(o.outcome_id), 0), 1)                   as release_rate_pct,
       round(avg(o.outcome_date - rc.intake_date), 1)               as avg_days_to_outcome
from rescue_case rc
join animal a   on a.animal_id = rc.animal_id
join species s  on s.species_id = a.species_id
left join outcome o on o.case_id = rc.case_id
group by s.animal_group
order by admissions desc;

-- Q6. Most common rescue reasons, with each reason's share of all intakes
--     (window function over an aggregate).
select rescue_reason,
       count(*)                                              as cases,
       round(100.0 * count(*) / sum(count(*)) over (), 1)    as pct_of_all
from rescue_case
group by rescue_reason
order by cases desc, rescue_reason
limit 10;

-- Q7. Staff workload: active animals and treatments in the last 30 days,
--     ranked within each role (window RANK with PARTITION BY).
select sm.role,
       sm.first_name || ' ' || sm.last_name as staff,
       count(distinct ca.animal_id) filter (where ca.end_date is null)  as active_animals,
       count(distinct t.treatment_id) filter (where t.treatment_date >= current_date - 30) as treatments_30d,
       rank() over (partition by sm.role
                    order by count(distinct ca.animal_id) filter (where ca.end_date is null) desc) as rank_in_role
from staff_member sm
left join care_assignment ca on ca.staff_id = sm.staff_id
left join treatment t        on t.staff_id = sm.staff_id
group by sm.staff_id
order by sm.role, rank_in_role;

-- Q8. Full housing history of one animal, with how long each stay lasted
--     (LAG shows where it came from).
select ha.assignment_id,
       e.enclosure_name,
       lag(e.enclosure_name) over (order by ha.start_at) as moved_from,
       ha.start_at,
       ha.end_at,
       coalesce(ha.end_at, now()) - ha.start_at         as duration
from housing_assignment ha
join enclosure e on e.enclosure_id = ha.enclosure_id
where ha.animal_id = 1004
order by ha.start_at;

-- Q9. Species seen most often, and whether each is linked to GBIF
--     (data-quality check: manually entered species have no gbif_key).
select coalesce(s.common_name, s.scientific_name) as species,
       s.scientific_name,
       s.gbif_key is not null                     as linked_to_gbif,
       count(a.animal_id)                         as admissions
from species s
left join animal a on a.species_id = s.species_id
group by s.species_id
order by admissions desc, species;

-- Q10. Data-quality audit: things the schema allows but staff should fix.
select 'Animal in care with no caregiver' as issue, a.animal_id::text as record
from animal a
join rescue_case rc on rc.animal_id = a.animal_id
where not exists (select 1 from outcome o where o.case_id = rc.case_id)
  and not exists (select 1 from care_assignment ca where ca.animal_id = a.animal_id and ca.end_date is null)
union all
select 'Animal in care with no feeding schedule', a.animal_id::text
from animal a
join rescue_case rc on rc.animal_id = a.animal_id
where not exists (select 1 from outcome o where o.case_id = rc.case_id)
  and not exists (select 1 from feeding_schedule f
                   where f.animal_id = a.animal_id and (f.end_at is null or f.end_at > now()))
union all
select 'Rescue case missing intake weight', rc.case_id::text
from rescue_case rc
where rc.initial_weight_grams is null
union all
select 'Species without a common name', s.scientific_name
from species s
where s.common_name is null
order by issue, record;
