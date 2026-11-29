-- =====================================================================
-- WildTrack sample data (fictional people; real GBIF species keys).
-- Dates are relative to current_date so the demo always looks "live".
-- Run once on an empty database, as the postgres role, in one
-- transaction (the deferred animal trigger checks at COMMIT).
-- Login accounts are NOT created here; see README "Demo accounts".
-- =====================================================================

begin;

-- ---------------------------------------------------------------- staff
insert into public.staff_member (staff_id, first_name, last_name, role, email) values
  (1, 'Maya',   'Patel',    'Veterinarian',  'vet@wildtrack.example'),
  (2, 'Jordan', 'Alvarez',  'Rehabilitator', 'rehab@wildtrack.example'),
  (3, 'Sam',    'Okafor',   'Volunteer',     'volunteer@wildtrack.example'),
  (4, 'Riley',  'Chen',     'Admin',         'admin@wildtrack.example'),
  (5, 'Dana',   'Brooks',   'Veterinarian',  'd.brooks@wildtrack.example'),
  (6, 'Marcus', 'Reed',     'Rehabilitator', 'm.reed@wildtrack.example'),
  (7, 'Priya',  'Osei',     'Rehabilitator', 'p.osei@wildtrack.example'),
  (8, 'Leo',    'Martinez', 'Volunteer',     'l.martinez@wildtrack.example'),
  (9, 'Hannah', 'Kim',      'Volunteer',     'h.kim@wildtrack.example');

-- ----------------------------------------------------------- enclosures
insert into public.enclosure (enclosure_id, enclosure_name, enclosure_type, location, capacity) values
  (1, 'Raptor Mews 1',   'Outdoor flight cage', 'North Yard',    4),
  (2, 'Raptor Mews 2',   'Outdoor flight cage', 'North Yard',    4),
  (3, 'Mammal Ward 1',   'Indoor nursery',      'Main Building', 6),
  (4, 'Reptile Room A',  'Climate-controlled',  'Main Building', 8),
  (5, 'Waterfowl Pond',  'Outdoor pond',        'South Yard',   10),
  (6, 'Songbird Aviary', 'Indoor aviary',       'Main Building',12),
  (7, 'ICU Incubators',  'Intensive care',      'Clinic',        3);

-- -------------------------------------------------------------- species
insert into public.species (species_id, scientific_name, common_name, animal_group, gbif_key) values
  ( 1, 'Buteo jamaicensis',       'Red-tailed Hawk',        'Bird',      2480542),
  ( 2, 'Strix varia',             'Barred Owl',             'Bird',      2497541),
  ( 3, 'Megascops asio',          'Eastern Screech-Owl',    'Bird',      2497415),
  ( 4, 'Anas platyrhynchos',      'Mallard',                'Bird',      9761484),
  ( 5, 'Branta canadensis',       'Canada Goose',           'Bird',      5232437),
  ( 6, 'Turdus migratorius',      'American Robin',         'Bird',      9510564),
  ( 7, 'Didelphis virginiana',    'Virginia Opossum',       'Mammal',    2439923),
  ( 8, 'Procyon lotor',           'Raccoon',                'Mammal',    5218786),
  ( 9, 'Sciurus carolinensis',    'Eastern Gray Squirrel',  'Mammal',    5219681),
  (10, 'Sylvilagus floridanus',   'Eastern Cottontail',     'Mammal',    2436886),
  (11, 'Terrapene carolina',      'Eastern Box Turtle',     'Reptile',   2443173),
  (12, 'Chrysemys picta',         'Painted Turtle',         'Reptile',   2443133),
  (13, 'Lithobates catesbeianus', 'American Bullfrog',      'Amphibian', 2427091),
  (14, 'Odocoileus virginianus',  'White-tailed Deer',      'Mammal',    2440965);

-- -------------------------------------------------------------- animals
insert into public.animal (animal_id, species_id, sex, age_group, identification_notes) values
  (1001,  1, 'F', 'Adult',    'USGS band 1123-45678 on right leg'),
  (1002, 11, 'M', 'Adult',    'Notch in 3rd marginal scute, red eyes'),
  (1003,  4, 'F', 'Adult',    null),
  (1004,  2, 'M', 'Adult',    'Splinted left wing'),
  (1005,  7, 'F', 'Infant',   'Litter A - green nail polish on left rear toe'),
  (1006,  7, 'M', 'Infant',   'Litter A - blue nail polish on left rear toe'),
  (1007,  3, 'U', 'Adult',    'Gray morph'),
  (1008,  5, 'M', 'Adult',    'Fishing line scar on right leg'),
  (1009,  6, 'U', 'Juvenile', null),
  (1010, 10, 'U', 'Infant',   'Nest of 4 brought in; this kit was weakest'),
  (1011,  9, 'F', 'Infant',   null),
  (1012,  8, 'M', 'Juvenile', 'Torn right ear'),
  (1013, 12, 'F', 'Adult',    'Epoxy patch on carapace'),
  (1014, 13, 'M', 'Adult',    null),
  (1015,  1, 'M', 'Juvenile', 'Lead level 0.45 ppm at intake'),
  (1016, 14, 'F', 'Infant',   'Spotted fawn, ~2 weeks old'),
  (1017,  4, 'M', 'Juvenile', null),
  (1018,  2, 'U', 'Juvenile', 'Fledgling, still has down on head'),
  (1019,  8, 'F', 'Adult',    null),
  (1020,  5, 'F', 'Adult',    null);

-- --------------------------------------------------------- rescue cases
insert into public.rescue_case (case_id, animal_id, intake_date, date_found, found_location, rescue_reason,
                                initial_condition, initial_weight_grams, finder_name, finder_phone) values
  ( 1, 1001, current_date - 58, current_date - 58, 'US-460 shoulder near Christiansburg',      'Hit by vehicle',          'Alert, unable to fly, left wing droop',               1120.00, 'Karen W.',  '540-555-0142'),
  ( 2, 1002, current_date - 52, current_date - 53, 'Huckleberry Trail, Blacksburg',            'Struck by lawn mower',    'Cracked carapace, mild bleeding',                      410.00, 'Tom B.',    '540-555-0177'),
  ( 3, 1003, current_date - 47, current_date - 47, 'Duck Pond, Virginia Tech campus',          'Fishing hook in bill',    'Bright, hook through lower mandible',                 1050.00, null,        null),
  ( 4, 1004, current_date - 40, current_date - 40, 'Prices Fork Rd, Blacksburg',               'Hit by vehicle',          'Quiet, closed fracture of left ulna',                  720.00, 'Luis M.',   '(540) 555-0101'),
  ( 5, 1005, current_date - 21, current_date - 21, 'Backyard on Toms Creek Rd',                'Orphaned (mother killed)','Cold, dehydrated, eyes closed',                         38.50, 'Aisha R.',  '540-555-0190'),
  ( 6, 1006, current_date - 21, current_date - 21, 'Backyard on Toms Creek Rd',                'Orphaned (mother killed)','Cold, dehydrated, eyes closed',                         41.20, 'Aisha R.',  '540-555-0190'),
  ( 7, 1007, current_date - 18, current_date - 18, 'Window strike, Newman Library',            'Window collision',        'Head trauma, anisocoria',                              165.00, null,        null),
  ( 8, 1008, current_date - 15, current_date - 16, 'Pandapas Pond, Jefferson NF',              'Entangled in fishing line','Line wrapped around right leg, swelling',            3900.00, 'Ranger station', '540-555-0123'),
  ( 9, 1009, current_date - 12, current_date - 12, 'Residential yard, Radford',                'Caught by cat',           'Puncture wounds on back',                               58.00, 'Megan T.',  '540-555-0166'),
  (10, 1010, current_date - 11, current_date - 11, 'Garden on Main St, Blacksburg',            'Nest disturbed',          'Weak, thin, hypothermic',                               22.00, null,        null),
  (11, 1011, current_date -  9, current_date -  9, 'Fallen tree, Heritage Park',               'Nest fell from tree',     'Bright, abrasions on face',                             45.00, 'City Parks crew', '540-555-0111'),
  (12, 1012, current_date -  8, current_date -  8, 'Dumpster behind Main St restaurant',       'Trapped in dumpster',     'Dehydrated, torn ear',                                1800.00, null,        null),
  (13, 1013, current_date -  7, current_date -  7, 'Pear Tree Rd crossing',                    'Hit by vehicle',          'Carapace fracture, alert',                             380.00, 'Nina P.',   '540-555-0150'),
  (14, 1014, current_date -  6, current_date -  6, 'Storm drain, Christiansburg',              'Trapped in storm drain',  'Abrasions, lethargic',                                 450.00, null,        null),
  (15, 1015, current_date -  5, current_date -  5, 'Farm field, Floyd County',                 'Weakness, unable to fly', 'Lead toxicosis suspected, green feces',                 980.00, 'J. Harmon', '540-555-0133'),
  (16, 1016, current_date -  4, current_date -  4, 'Roadside, Ellett Valley',                  'Orphaned (doe hit by car)','Bright, alert, mild dehydration',                     2900.00, 'VDOT crew', '540-555-0188'),
  (17, 1017, current_date -  3, current_date -  3, 'Stroubles Creek',                          'Separated from family',   'Healthy, thin',                                        620.00, null,        null),
  (18, 1018, current_date -  1, current_date -  1, 'Gateway Park trail',                       'Fell from nest',          'Bright, unable to perch well',                         410.00, 'Chris D.',  '540-555-0108'),
  (19, 1019, current_date - 35, current_date - 35, 'Garage, Blacksburg',                       'Respiratory signs',       'Nasal discharge, lethargic',                          5200.00, 'Ken L.',    '540-555-0125'),
  (20, 1020, current_date - 30, current_date - 31, 'Claytor Lake shoreline',                   'Hit by boat',             'Open fracture of right leg, severe blood loss',        3600.00, 'Claytor Lake SP', '540-555-0199');

-- -------------------------------------------------- housing (with moves)
insert into public.housing_assignment (animal_id, enclosure_id, start_at, end_at) values
  -- discharged animals: closed history
  (1001, 7, (current_date - 58) + time '10:00', (current_date - 50) + time '09:00'),
  (1001, 1, (current_date - 50) + time '09:00', (current_date - 10) + time '11:00'),
  (1003, 5, (current_date - 47) + time '14:00', (current_date - 20) + time '10:00'),
  (1010, 3, (current_date - 11) + time '16:00', (current_date -  9) + time '07:30'),
  (1019, 3, (current_date - 35) + time '12:00', (current_date - 28) + time '13:00'),
  (1020, 7, (current_date - 30) + time '18:00', (current_date - 30) + time '21:00'),
  -- animals in care: earlier stays then current one
  (1002, 7, (current_date - 52) + time '11:00', (current_date - 45) + time '09:00'),
  (1002, 4, (current_date - 45) + time '09:00', null),
  (1004, 7, (current_date - 40) + time '17:00', (current_date - 33) + time '10:00'),
  (1004, 1, (current_date - 33) + time '10:00', null),
  (1005, 3, (current_date - 21) + time '15:00', null),
  (1006, 3, (current_date - 21) + time '15:00', null),
  (1007, 7, (current_date - 18) + time '09:30', (current_date - 14) + time '09:00'),
  (1007, 2, (current_date - 14) + time '09:00', null),
  (1008, 5, (current_date - 15) + time '13:00', null),
  (1009, 6, (current_date - 12) + time '12:00', null),
  (1011, 3, (current_date -  9) + time '10:00', null),
  (1012, 3, (current_date -  8) + time '19:00', null),
  (1013, 4, (current_date -  7) + time '08:30', null),
  (1014, 4, (current_date -  6) + time '16:00', null),
  (1015, 7, (current_date -  5) + time '11:00', null),
  (1016, 3, (current_date -  4) + time '14:00', null),
  (1017, 5, (current_date -  3) + time '10:00', null),
  (1018, 7, (current_date -  1) + time '17:00', null);

-- ------------------------------------------------------ care assignments
insert into public.care_assignment (staff_id, animal_id, assigned_date, end_date) values
  (2, 1001, current_date - 58, current_date - 10),
  (6, 1003, current_date - 47, current_date - 20),
  (7, 1010, current_date - 11, current_date -  9),
  (6, 1019, current_date - 35, current_date - 28),
  (2, 1002, current_date - 52, null),
  (2, 1004, current_date - 40, null),
  (1, 1004, current_date - 40, null),
  (7, 1005, current_date - 21, null),
  (7, 1006, current_date - 21, null),
  (8, 1005, current_date - 20, null),
  (8, 1006, current_date - 20, null),
  (2, 1007, current_date - 18, null),
  (6, 1008, current_date - 15, null),
  (9, 1009, current_date - 12, null),
  (7, 1011, current_date -  9, null),
  (6, 1012, current_date -  8, null),
  (2, 1013, current_date -  7, null),
  (3, 1014, current_date -  6, null),
  (1, 1015, current_date -  5, null),
  (2, 1015, current_date -  5, null),
  (7, 1016, current_date -  4, null),
  (6, 1017, current_date -  3, null),
  (2, 1018, current_date -  1, null);

-- ------------------------------------------------------------ treatments
insert into public.treatment (animal_id, staff_id, treatment_date, treatment_type, notes, follow_up_due_date, follow_up_completed_at) values
  (1001, 1, current_date - 58, 'Exam & radiograph',  'Soft-tissue injury only, no fracture', current_date - 51, (current_date - 51) + time '10:00'),
  (1001, 2, current_date - 25, 'Flight conditioning','Creance flights, good lift',           null, null),
  (1002, 1, current_date - 52, 'Shell repair',       'Bridged fracture with epoxy and zip ties', current_date - 38, (current_date - 38) + time '14:00'),
  (1002, 1, current_date - 10, 'Shell recheck',      'Healing well, no infection',          current_date + 5, null),
  (1003, 5, current_date - 47, 'Hook removal',       'Removed under sedation',              current_date - 40, (current_date - 40) + time '09:00'),
  (1004, 1, current_date - 40, 'Wing wrap',          'Figure-eight wrap for ulna fracture',  current_date - 26, (current_date - 26) + time '11:00'),
  (1004, 1, current_date - 12, 'Wing splint recheck','Healing on track, mild swelling',      current_date - 2, null),
  (1005, 7, current_date - 21, 'Rehydration',        'SQ fluids, warmed',                    current_date - 18, (current_date - 18) + time '08:00'),
  (1006, 7, current_date - 21, 'Rehydration',        'SQ fluids, warmed',                    current_date - 18, (current_date - 18) + time '08:00'),
  (1006, 7, current_date -  3, 'Weight check',       'Gaining 3-4 g/day',                    current_date + 4, null),
  (1007, 5, current_date - 18, 'Neuro exam',         'Started anti-inflammatory',            current_date - 11, (current_date - 11) + time '15:00'),
  (1008, 6, current_date - 15, 'Line removal',       'Removed monofilament, cleaned wound',  current_date + 2, null),
  (1009, 1, current_date - 12, 'Wound care',         'Cleaned punctures, started antibiotic', current_date - 5, (current_date - 5) + time '09:30'),
  (1010, 7, current_date - 11, 'Warming & fluids',   'Poor response',                        null, null),
  (1012, 6, current_date -  8, 'Ear laceration',     'Cleaned and glued',                    current_date + 6, null),
  (1013, 1, current_date -  7, 'Shell repair',       'Epoxy patch applied',                  current_date + 3, null),
  (1014, 2, current_date -  6, 'Wound care',         'Topical silver sulfadiazine',          current_date + 1, null),
  (1015, 1, current_date -  5, 'Blood lead test',    '0.45 ppm, started chelation',          current_date + 1, null),
  (1016, 7, current_date -  4, 'Intake exam',        'Healthy fawn, bottle feeding started', null, null),
  (1018, 2, current_date -  1, 'Intake exam',        'No injuries, needs to grow',           current_date + 7, null),
  (1019, 5, current_date - 35, 'Exam',               'Suspected distemper',                  null, null),
  (1020, 5, current_date - 30, 'Emergency exam',     'Non-repairable fracture, poor prognosis', null, null);

-- -------------------------------------------------------- medication plans
insert into public.medication_plan (animal_id, medication_name, dose_amount, dose_unit, interval_hours, start_at, end_at) values
  (1001, 'Meloxicam',        0.560, 'mg',  24, (current_date - 58) + time '12:00', (current_date - 48) + time '12:00'),
  (1002, 'Meloxicam',        0.082, 'mg',  24, (current_date - 12) + time '09:00', null),
  (1002, 'Enrofloxacin',     2.050, 'mg',  24, (current_date - 52) + time '12:00', (current_date - 38) + time '12:00'),
  (1004, 'Meloxicam',        0.360, 'mg',  24, (current_date - 40) + time '18:00', (current_date - 20) + time '18:00'),
  (1007, 'Meloxicam',        0.083, 'mg',  24, (current_date - 18) + time '10:00', (current_date - 8)  + time '10:00'),
  (1008, 'Amoxicillin',     58.500, 'mg',  12, (current_date - 15) + time '14:00', (current_date + 5)  + time '14:00'),
  (1009, 'Amoxicillin-clav', 7.250, 'mg',  12, (current_date - 12) + time '13:00', (current_date + 2)  + time '13:00'),
  (1013, 'Meloxicam',        0.076, 'mg',  24, (current_date -  7) + time '09:00', null),
  (1015, 'CaNa2EDTA',       34.300, 'mg',  12, (current_date -  5) + time '12:00', (current_date + 9)  + time '12:00');

-- ------------------------------------------------------ feeding schedules
insert into public.feeding_schedule (animal_id, food_type, amount, amount_unit, interval_hours, start_at, end_at) values
  (1001, 'Thawed mice',              3.00, 'each', 24, (current_date - 55) + time '17:00', (current_date - 10) + time '11:00'),
  (1002, 'Earthworms & greens',     25.00, 'g',    48, (current_date - 50) + time '10:00', null),
  (1004, 'Thawed mice',              2.00, 'each', 24, (current_date - 38) + time '17:00', null),
  (1005, 'Esbilac formula',          3.00, 'mL',    4, (current_date - 21) + time '18:00', null),
  (1006, 'Esbilac formula',          3.00, 'mL',    4, (current_date - 21) + time '18:00', null),
  (1007, 'Thawed mice',              1.00, 'each', 24, (current_date - 16) + time '17:00', null),
  (1008, 'Waterfowl pellets',      150.00, 'g',    12, (current_date - 15) + time '16:00', null),
  (1009, 'Mealworms & berries',     12.00, 'g',     2, (current_date - 12) + time '14:00', null),
  (1011, 'Fox Valley 32/40',         2.50, 'mL',    4, (current_date -  9) + time '12:00', null),
  (1012, 'Kibble, fruit, egg',     120.00, 'g',    12, (current_date -  8) + time '20:00', null),
  (1013, 'Earthworms & greens',     20.00, 'g',    48, (current_date -  7) + time '10:00', null),
  (1014, 'Crickets',                 6.00, 'each', 48, (current_date -  6) + time '17:00', null),
  (1015, 'Thawed rats (lead-free)',  1.00, 'each', 24, (current_date -  4) + time '17:00', null),
  (1016, 'Goat milk replacer',     240.00, 'mL',    6, (current_date -  4) + time '15:00', null),
  (1017, 'Waterfowl pellets',       60.00, 'g',    12, (current_date -  3) + time '12:00', null),
  (1018, 'Chopped mice',            40.00, 'g',     8, (current_date -  1) + time '18:00', null);

-- -------------------------------------------- outcomes (inserted last)
insert into public.outcome (case_id, outcome_type, outcome_date, outcome_location, notes) values
  ( 1, 'Released',    current_date - 10, 'Pandapas Pond, Jefferson NF',                  'Strong flight, released near capture site'),
  ( 3, 'Released',    current_date - 20, 'Duck Pond, Virginia Tech campus',              null),
  (10, 'Deceased',    current_date -  9, null,                                           'Died overnight despite supportive care'),
  (19, 'Transferred', current_date - 28, 'Southwest Virginia Wildlife Center, Roanoke',  'Transferred for rabies-vector species quarantine'),
  (20, 'Euthanized',  current_date - 30, null,                                           'Humane euthanasia, non-repairable fracture');

-- ---------------------------------------- clinician-set care status (migration 0005)
update public.animal set care_status = 'In Treatment' where animal_id in (1002, 1004, 1008, 1009, 1012, 1013);
update public.animal set care_status = 'Critical' where animal_id in (1015, 1011);
update public.animal set care_status = 'Ready for Release' where animal_id in (1007, 1017);

-- ---------------------------------------- move identity counters past seed
select setval(pg_get_serial_sequence('public.staff_member', 'staff_id'),        (select max(staff_id) from public.staff_member));
select setval(pg_get_serial_sequence('public.enclosure', 'enclosure_id'),       (select max(enclosure_id) from public.enclosure));
select setval(pg_get_serial_sequence('public.species', 'species_id'),           (select max(species_id) from public.species));
select setval(pg_get_serial_sequence('public.animal', 'animal_id'),             (select max(animal_id) from public.animal));
select setval(pg_get_serial_sequence('public.rescue_case', 'case_id'),          (select max(case_id) from public.rescue_case));

commit;
