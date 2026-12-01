# rehab: Wildlife Rehabilitation Tracking System

CS 4604 project by Aidan Nguyen, Ethan Nguyen, Chong Ou-Yang and Benjamin Li.

rehab keeps the records of a wildlife rehabilitation center: each rescued animal's
intake, species (from the GBIF API), enclosure, caregivers, treatments, medication plans,
feeding schedules and final outcome.

- **Database:** PostgreSQL on Supabase (project `DBMS`)
- **App:** React + TypeScript (Vite), talking to the database through `@supabase/supabase-js`
- **Security:** Supabase Auth sign-in plus PostgreSQL row-level security by staff role

## Running it

```bash
npm install
cp .env.example .env.local   # then fill in the URL and publishable key
npm run dev                  # http://localhost:5173
```

`.env.local` needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, both under
Supabase → Project Settings → API. The publishable key is safe to ship to a browser:
signed-out requests are refused, and row-level security decides what each signed-in user can do.

### Accounts

A signed-in user is treated as the staff member whose `staff_member.email` matches their
**confirmed** login email. The sample data has one staff record per role:

| Email                     | Role          |
| ------------------------- | ------------- |
| `admin@rehab.example`     | Admin         |
| `vet@rehab.example`       | Veterinarian  |
| `rehab@rehab.example`     | Rehabilitator |
| `volunteer@rehab.example` | Volunteer     |

To create the logins: Supabase dashboard → **Authentication → Users → Add user → Create new user**,
enter one of the emails above with a password, and tick **Auto Confirm User**.
For a real account, an admin adds the person on the Staff page; they then use
**Create an account** on the sign-in screen and confirm their email.

To change a password, open **My profile → Password**. The form asks for the current password
and only accepts a new one that meets every rule on the live checklist: at least 10 characters,
upper- and lowercase letters, a number or symbol, no name or email, not a common password,
and different from the current one. By default it also signs you out on your other devices.

## What each role can do

| Action                                         | Admin | Vet | Rehab | Volunteer |
| ---------------------------------------------- | :---: | :-: | :---: | :-------: |
| View animals, enclosures, staff, reports        |   ✓   |  ✓  |   ✓   |     ✓     |
| New intake, move enclosure, assign caregivers   |   ✓   |  ✓  |   ✓   |           |
| Log treatments, feeding schedules, outcomes     |       |  ✓  |   ✓   |           |
| Change an animal's care status                  |       |  ✓  |   ✓   |           |
| Flag an animal for review, mark it reviewed     |       |  ✓  |   ✓   |           |
| Prescribe medication, record euthanasia         |       |  ✓  |       |           |
| Manage staff and enclosures, view any profile   |   ✓   |     |       |           |
| See the finder's name and phone                 |   ✓   |  ✓  |   ✓   |           |

The app hides buttons a role cannot use, but the database enforces every rule. Requests sent
straight to the API get the same answer.

## Repository layout

```
supabase/
  migrations/                 schema, constraints, triggers, RLS, views, transactions (applied in order)
  seed.sql                    sample data (fictional people, real GBIF species keys)
  tests/database_tests.sql    86 database tests, run in one transaction and rolled back
  queries/report_queries.sql  10 example queries (joins, aggregates, window functions)
src/
  lib/        Supabase client, auth/role context, GBIF client, types
  components/ layout and shared UI
  pages/      Home, Animals, Animal detail, New Intake, Enclosures, Staff, Reports
```

## Database design highlights

- **11 tables** from the ER design, in 3NF. Animals also carry a clinician-set `care_status`
  (Critical / In Treatment / Stable / Ready for Release), stamped with who changed it and when.
  The original design had no status field; it was added in migration 0005. An animal shows as
  **Needs Review** when a vet or rehabilitator flags it (with an optional note; migration 0006)
  or when one of its treatment follow-ups is overdue. PostgreSQL identifiers are snake_case
  (`RescueCase` → `rescue_case`).
- **Integrity rules:** CHECK constraints (allowed values, positive amounts, date order),
  UNIQUE keys, and FKs with `ON DELETE RESTRICT`. On top of those:
  - one active housing assignment per animal (partial unique index), and stays that never overlap
    in time (exclusion constraint)
  - enclosure capacity enforced by a trigger that locks the enclosure row, so two simultaneous intakes
    cannot both take the last space
  - every animal must have a rescue case and a housing assignment (deferred constraint trigger,
    checked at commit)
  - discharged animals cannot be re-housed or given new medication, feeding or caregivers
  - treatment and outcome dates cannot precede intake, and Released/Transferred outcomes need a location
- **Transactions** (`create_intake`, `move_animal`, `record_outcome`, `assign_caregiver`):
  each multi-step change runs as one PostgreSQL function, so it either completes or is rolled back.
- **Views:** `animal_overview`, `enclosure_occupancy`, `upcoming_follow_ups`, `staff_workload`,
  `outcome_summary`.

## Testing

```bash
npm test                                                  # GBIF mapping and password-rule unit tests
npm run build                                             # type-check + production build
psql "$DATABASE_URL" -f supabase/tests/database_tests.sql # database tests (needs seed data)
```

The database tests can also be pasted into the Supabase SQL editor. They print PASS/FAIL for each
check and then roll back, so nothing is changed.

## Rebuilding the database from scratch

Run the files in `supabase/migrations/` in order, then `supabase/seed.sql`, either in the
SQL editor or with `supabase db reset` from the Supabase CLI.

## Data sources

- [GBIF Species API](https://techdocs.gbif.org/en/openapi/v1/species): species search in the intake form
- [WRMD](https://wrmd.org/importing) and the
  [Virginia DWR rehabilitator report form](https://dwr.virginia.gov/forms-download/wildlife-rehabilitator-report-form.pdf)
  guided which fields we store
