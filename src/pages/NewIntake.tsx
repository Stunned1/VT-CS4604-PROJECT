import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { describeError, supabase } from '../lib/supabase';
import { must, useLoad } from '../lib/useLoad';
import { useAuth } from '../lib/auth';
import { searchGbifSpecies, type GbifSpecies } from '../lib/gbif';
import { AGE_GROUPS, ANIMAL_GROUPS, CARE_STATUSES, SEXES, type EnclosureOccupancy } from '../lib/types';
import { todayISO, validatePhone } from '../lib/format';
import { Card, ErrorNote, Field, Loading } from '../components/ui';

const blank = {
  scientificName: '', commonName: '', animalGroup: 'Bird', gbifKey: null as number | null,
  sex: 'U', ageGroup: 'Unknown', identificationNotes: '',
  intakeDate: todayISO(), dateFound: '', foundLocation: '', rescueReason: '', initialCondition: '',
  initialWeight: '', finderName: '', finderPhone: '', enclosureId: '', assignMe: true, careStatus: 'Stable',
};

export default function NewIntake() {
  const navigate = useNavigate();
  const { staff, can } = useAuth();
  const [form, setForm] = useState(blank);
  const set = (patch: Partial<typeof blank>) => setForm((f) => ({ ...f, ...patch }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // GBIF search (debounced, cancellable).
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GbifSpecies[]>([]);
  const [searching, setSearching] = useState(false);
  const [gbifError, setGbifError] = useState('');
  useEffect(() => {
    if (query.trim().length < 3) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      setGbifError('');
      searchGbifSpecies(query, ctrl.signal)
        .then(setResults)
        .catch((e: Error) => e.name !== 'AbortError' && setGbifError('GBIF is unavailable right now — enter the species manually.'))
        .finally(() => setSearching(false));
    }, 350);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query]);

  const { data: enclosures, error: loadError } = useLoad(
    async () => must(await supabase.from('enclosure_occupancy').select('*').order('enclosure_name')) as EnclosureOccupancy[],
    [],
  );

  if (!can('Admin', 'Veterinarian', 'Rehabilitator')) {
    return <ErrorNote message="Your role cannot create intakes. Ask a rehabilitator, veterinarian or admin." />;
  }
  if (loadError) return <ErrorNote message={loadError} />;
  if (!enclosures) return <Loading />;

  const phoneError = validatePhone(form.finderPhone);
  const clinical = can('Veterinarian', 'Rehabilitator');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (phoneError) return;
    setBusy(true);
    setError('');
    // One RPC = one transaction: species, animal, rescue case, housing (and
    // caregiver) are created together or not at all.
    const { data, error } = await supabase.rpc('create_intake', {
      p_scientific_name: form.scientificName.trim(),
      p_common_name: form.commonName.trim() || undefined,
      p_animal_group: form.animalGroup,
      p_gbif_key: form.gbifKey ?? undefined,
      p_sex: form.sex,
      p_age_group: form.ageGroup,
      p_identification_notes: form.identificationNotes.trim() || undefined,
      p_intake_date: form.intakeDate,
      p_date_found: form.dateFound || undefined,
      p_found_location: form.foundLocation.trim(),
      p_rescue_reason: form.rescueReason.trim(),
      p_initial_condition: form.initialCondition.trim(),
      p_initial_weight_grams: form.initialWeight ? Number(form.initialWeight) : undefined,
      p_finder_name: form.finderName.trim() || undefined,
      p_finder_phone: form.finderPhone.trim() || undefined,
      p_enclosure_id: Number(form.enclosureId),
      p_caregiver_staff_id: clinical && form.assignMe && staff ? staff.staff_id : undefined,
      p_care_status: clinical ? form.careStatus : undefined,
    });
    setBusy(false);
    if (error) return setError(describeError(error));
    navigate(`/animals/${data as number}`);
  }

  return (
    <div className="stack narrow">
      <div className="crumbs"><Link to="/">Dashboard</Link> / New Intake</div>
      <div className="page-title">
        <h1>New Rescue Intake</h1>
        <span className="muted">Creates a new animal record and rescue case.</span>
      </div>

      <form className="stack" onSubmit={submit}>
        <Card title="Species">
          <div className="form-grid pad">
            <Field label="Search GBIF species database" wide
              hint={searching ? 'Searching GBIF…' : gbifError || 'Search by common or scientific name, or fill in the fields below.'}>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. Buteo jamaicensis, Red-tailed hawk" />
            </Field>
            {results.length > 0 && (
              <ul className="gbif-results field-wide">
                {results.map((r) => (
                  <li key={r.gbifKey}>
                    <button type="button" onClick={() => {
                      set({ scientificName: r.scientificName, commonName: r.commonName ?? '', animalGroup: r.animalGroup, gbifKey: r.gbifKey });
                      setResults([]);
                      setQuery('');
                    }}>
                      <strong>{r.commonName ?? r.scientificName}</strong> <em>{r.scientificName}</em>
                      <span className="muted small"> · {r.animalGroup} · {r.taxonPath} · GBIF {r.gbifKey}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Field label="Scientific name" hint={form.gbifKey ? `Linked to GBIF taxon ${form.gbifKey}` : 'Entered manually'}>
              {/* Editing the name by hand unlinks the GBIF key so the two can never disagree. */}
              <input required maxLength={120} value={form.scientificName}
                onChange={(e) => set({ scientificName: e.target.value, gbifKey: null })} />
            </Field>
            <Field label="Common name">
              <input maxLength={100} value={form.commonName} onChange={(e) => set({ commonName: e.target.value })} />
            </Field>
            <Field label="Animal group">
              <select value={form.animalGroup} onChange={(e) => set({ animalGroup: e.target.value })}>
                {ANIMAL_GROUPS.map((g) => <option key={g}>{g}</option>)}
              </select>
            </Field>
          </div>
        </Card>

        <Card title="Animal details">
          <div className="form-grid pad">
            <Field label="Sex">
              <select value={form.sex} onChange={(e) => set({ sex: e.target.value })}>
                {SEXES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </Field>
            <Field label="Age group">
              <select value={form.ageGroup} onChange={(e) => set({ ageGroup: e.target.value })}>
                {AGE_GROUPS.map((g) => <option key={g}>{g}</option>)}
              </select>
            </Field>
            {clinical && (
              <Field label="Initial status" hint="Can be changed later on the animal's page.">
                <select value={form.careStatus} onChange={(e) => set({ careStatus: e.target.value })}>
                  {CARE_STATUSES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </Field>
            )}
            <Field label="Identification notes" wide>
              <textarea rows={2} maxLength={300} value={form.identificationNotes}
                onChange={(e) => set({ identificationNotes: e.target.value })} placeholder="Leg bands, scars, markings…" />
            </Field>
          </div>
        </Card>

        <Card title="Rescue case">
          <div className="form-grid pad">
            <Field label="Intake date">
              <input type="date" required max={todayISO()} value={form.intakeDate} onChange={(e) => set({ intakeDate: e.target.value })} />
            </Field>
            <Field label="Date found">
              <input type="date" max={form.intakeDate} value={form.dateFound} onChange={(e) => set({ dateFound: e.target.value })} />
            </Field>
            <Field label="Found location" wide>
              <input required maxLength={150} value={form.foundLocation} onChange={(e) => set({ foundLocation: e.target.value })}
                placeholder="e.g. Pandapas Pond trailhead, Blacksburg" />
            </Field>
            <Field label="Rescue reason" wide>
              <input required maxLength={150} value={form.rescueReason} onChange={(e) => set({ rescueReason: e.target.value })}
                placeholder="e.g. Hit by vehicle, orphaned, entangled" />
            </Field>
            <Field label="Initial condition" wide>
              <textarea required rows={2} maxLength={300} value={form.initialCondition}
                onChange={(e) => set({ initialCondition: e.target.value })} placeholder="Describe condition on intake" />
            </Field>
            <Field label="Initial weight (g)">
              <input type="number" min={0.01} step="any" value={form.initialWeight} onChange={(e) => set({ initialWeight: e.target.value })} />
            </Field>
            <Field label="Assign enclosure">
              <select required value={form.enclosureId} onChange={(e) => set({ enclosureId: e.target.value })}>
                <option value="">Choose…</option>
                {enclosures.map((e) => (
                  <option key={e.enclosure_id} value={e.enclosure_id} disabled={e.available <= 0}>
                    {e.enclosure_name} — {e.occupied} of {e.capacity}{e.available <= 0 ? ' (full)' : ''}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Finder name" hint="Optional">
              <input maxLength={100} value={form.finderName} onChange={(e) => set({ finderName: e.target.value })} />
            </Field>
            <Field label="Finder phone" hint="Optional" error={phoneError}>
              <input type="tel" maxLength={20} value={form.finderPhone} onChange={(e) => set({ finderPhone: e.target.value })} />
            </Field>
            {clinical && (
              <label className="checkbox field-wide">
                <input type="checkbox" checked={form.assignMe} onChange={(e) => set({ assignMe: e.target.checked })} />
                Assign me as a caregiver
              </label>
            )}
          </div>
        </Card>

        <ErrorNote message={error} />
        <div className="form-actions">
          <Link to="/" className="btn">Cancel</Link>
          <button className="btn btn-primary" disabled={busy || !!phoneError}>{busy ? 'Creating…' : 'Create Record'}</button>
        </div>
      </form>
    </div>
  );
}
