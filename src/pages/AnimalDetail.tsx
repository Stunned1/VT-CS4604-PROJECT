import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { describeError, supabase } from '../lib/supabase';
import { must, useLoad } from '../lib/useLoad';
import { useAuth } from '../lib/auth';
import {
  CARE_STATUSES, OUTCOME_TYPES, RESCUE_CASE_COLUMNS,
  type AnimalOverview, type CareAssignment, type EnclosureOccupancy, type FeedingSchedule,
  type HousingAssignment, type MedicationPlan, type Outcome, type RescueCase, type StaffMember, type Treatment,
} from '../lib/types';
import { formatDate, formatDateTime, sexLabel, todayISO } from '../lib/format';
import { Card, Empty, ErrorNote, Field, Loading, Modal, NeedsReviewFlag, STATUS_TONES, StatusBadge } from '../components/ui';

type Tab = 'treatments' | 'medications' | 'feeding' | 'housing' | 'case';
type Dialog = null | 'treatment' | 'medication' | 'feeding' | 'move' | 'outcome' | 'assign' | 'review';

const isActive = (row: { start_at: string; end_at: string | null }) =>
  new Date(row.start_at) <= new Date() && (!row.end_at || new Date(row.end_at) > new Date());

/** datetime-local value for "now" in local time. */
function nowLocal(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
const toIso = (local: string) => (local ? new Date(local).toISOString() : null);

export default function AnimalDetail() {
  const id = Number(useParams().id);
  const { staff, can } = useAuth();
  const [tab, setTab] = useState<Tab>('treatments');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [actionError, setActionError] = useState('');

  const { data, error, loading, reload } = useLoad(async () => {
    const overview = must(
      await supabase.from('animal_overview').select('*').eq('animal_id', id).maybeSingle(),
    ) as AnimalOverview | null;
    if (!overview) return null;
    const [rescue, outcome, treatments, meds, feeding, housing, care, enclosures, staffList] = await Promise.all([
      supabase.from('rescue_case').select(RESCUE_CASE_COLUMNS).eq('animal_id', id).single(),
      supabase.from('outcome').select('*').eq('case_id', overview.case_id).maybeSingle(),
      supabase.from('treatment').select('*, staff_member(first_name, last_name)').eq('animal_id', id)
        .order('treatment_date', { ascending: false }).order('treatment_id', { ascending: false }),
      supabase.from('medication_plan').select('*').eq('animal_id', id).order('start_at', { ascending: false }),
      supabase.from('feeding_schedule').select('*').eq('animal_id', id).order('start_at', { ascending: false }),
      supabase.from('housing_assignment').select('*, enclosure(enclosure_name, location)').eq('animal_id', id)
        .order('start_at', { ascending: false }),
      supabase.from('care_assignment').select('*, staff_member(first_name, last_name, role)').eq('animal_id', id)
        .order('assigned_date'),
      supabase.from('enclosure_occupancy').select('*').order('enclosure_name'),
      supabase.from('staff_member').select('*').order('last_name'),
    ]);
    return {
      overview,
      rescue: must(rescue) as unknown as RescueCase,
      outcome: must(outcome) as Outcome | null,
      treatments: must(treatments) as Treatment[],
      meds: must(meds) as MedicationPlan[],
      feeding: must(feeding) as FeedingSchedule[],
      housing: must(housing) as HousingAssignment[],
      care: must(care) as CareAssignment[],
      enclosures: must(enclosures) as EnclosureOccupancy[],
      staffList: must(staffList) as StaffMember[],
    };
  }, [id]);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote message={error} />;
  if (!data) return <Empty>Animal #{id} was not found. <Link to="/animals">Back to animals</Link></Empty>;

  const { overview: a, rescue, outcome } = data;
  const inCare = a.in_care;
  const clinical = can('Veterinarian', 'Rehabilitator');
  const intakeStaff = can('Admin', 'Veterinarian', 'Rehabilitator');
  const activeCare = data.care.filter((c) => !c.end_date);
  const activeMeds = data.meds.filter(isActive);

  /** Run a write, show a friendly error or reload on success. */
  async function act(run: () => PromiseLike<{ error: unknown }>) {
    setActionError('');
    const { error } = await run();
    if (error) setActionError(describeError(error as Error));
    else reload();
  }
  const closeAndReload = () => {
    setDialog(null);
    reload();
  };

  return (
    <div className="stack">
      <div className="crumbs"><Link to="/">Dashboard</Link> / <Link to="/animals">Animals</Link> / #{a.animal_id}</div>

      <div className="detail-grid">
        <div className="stack">
          <Card>
            <div className="animal-head">
              <div>
                <div className="eyebrow">Animal #{a.animal_id} · Case #{a.case_id}</div>
                <h1>{a.common_name ?? a.scientific_name}</h1>
                <em className="sci">{a.scientific_name}</em> <span className="muted">· {a.animal_group}</span>
              </div>
              <div className="status-control">
                {clinical && inCare ? (
                  // Only vets/rehabilitators can change status; the database enforces the same rule.
                  <select
                    aria-label="Care status"
                    className={`status-select tone-${STATUS_TONES[a.care_status]}`}
                    value={a.care_status}
                    onChange={(e) => {
                      const care_status = e.target.value;
                      act(() => supabase.from('animal').update({ care_status }).eq('animal_id', a.animal_id));
                    }}
                  >
                    {CARE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                ) : (
                  <StatusBadge status={a.status} />
                )}
                {a.needs_review && <NeedsReviewFlag animal={a} />}
                {inCare && a.status_updated_at && (
                  <div className="status-meta">
                    Status set {formatDateTime(a.status_updated_at)}
                    {a.status_updated_by_name && ` by ${a.status_updated_by_name}`}
                  </div>
                )}
              </div>
            </div>
            <dl className="facts">
              <div><dt>Sex</dt><dd>{sexLabel(a.sex)}</dd></div>
              <div><dt>Age group</dt><dd>{a.age_group}</dd></div>
              <div><dt>Enclosure</dt><dd>{a.enclosure_name ?? '—'}</dd></div>
              <div><dt>Intake date</dt><dd>{formatDate(a.intake_date)}</dd></div>
              <div className="span-2"><dt>Identification notes</dt><dd>{a.identification_notes ?? '—'}</dd></div>
              {outcome && (
                <div className="span-2">
                  <dt>Outcome</dt>
                  <dd>
                    {outcome.outcome_type} on {formatDate(outcome.outcome_date)}
                    {outcome.outcome_location && ` · ${outcome.outcome_location}`}
                    {outcome.notes && <div className="muted">{outcome.notes}</div>}
                  </dd>
                </div>
              )}
            </dl>
          </Card>

          {a.needs_review && (
            <div className="review-note">
              {a.review_requested && (
                <p>
                  <span>
                    {a.review_note ?? 'Flagged for review.'}{' '}
                    <span className="muted small">
                      {a.review_requested_by_name ? `${a.review_requested_by_name}, ` : ''}
                      {a.review_requested_at && formatDateTime(a.review_requested_at)}
                    </span>
                  </span>
                  {clinical && (
                    <span className="right nowrap">
                      <button className="btn btn-xs" onClick={() => setDialog('review')}>Edit</button>{' '}
                      <button className="btn btn-xs" onClick={() => act(() =>
                        supabase.from('animal').update({ review_requested: false }).eq('animal_id', a.animal_id))}>
                        Mark reviewed
                      </button>
                    </span>
                  )}
                </p>
              )}
              {a.follow_up_overdue && (
                <p>
                  <span>A treatment follow-up is overdue. It clears once the follow-up is marked done.</span>
                  {tab !== 'treatments' && (
                    <button className="btn btn-xs" onClick={() => setTab('treatments')}>Show treatments</button>
                  )}
                </p>
              )}
            </div>
          )}

          <ErrorNote message={actionError} />

          <Card>
            <div className="tabs" role="tablist">
              {([
                ['treatments', 'Treatments'], ['medications', 'Medication Plans'], ['feeding', 'Feeding Schedule'],
                ['housing', 'Housing History'], ['case', 'Rescue Case'],
              ] as [Tab, string][]).map(([key, label]) => (
                <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'tab active' : 'tab'}
                  onClick={() => setTab(key)}>{label}</button>
              ))}
            </div>

            {tab === 'treatments' && (
              <TabBody
                action={clinical && <button className="btn btn-sm" onClick={() => setDialog('treatment')}>+ Add Treatment</button>}
              >
                {data.treatments.length === 0 ? <Empty>No treatments recorded.</Empty> : (
                  <table className="table">
                    <thead><tr><th>Date</th><th>Type</th><th>Staff</th><th>Notes</th><th>Follow-up</th></tr></thead>
                    <tbody>
                      {data.treatments.map((t) => (
                        <tr key={t.treatment_id}>
                          <td>{formatDate(t.treatment_date)}</td>
                          <td>{t.treatment_type}</td>
                          <td>{t.staff_member ? `${t.staff_member.first_name} ${t.staff_member.last_name}` : '—'}</td>
                          <td>{t.notes ?? '—'}</td>
                          <td>
                            {!t.follow_up_due_date ? '—'
                              : t.follow_up_completed_at ? <span className="muted">Done {formatDate(t.follow_up_completed_at)}</span>
                              : (
                                <span className="nowrap">
                                  <span className={t.follow_up_due_date < todayISO() ? 'warn-text' : ''}>
                                    {t.follow_up_due_date < todayISO() ? 'Overdue · ' : 'Due '}{formatDate(t.follow_up_due_date)}
                                  </span>
                                  {clinical && inCare && (
                                    <button className="btn btn-xs" onClick={() => act(() =>
                                      supabase.from('treatment').update({ follow_up_completed_at: new Date().toISOString() })
                                        .eq('treatment_id', t.treatment_id))}>Mark done</button>
                                  )}
                                </span>
                              )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </TabBody>
            )}

            {tab === 'medications' && (
              <TabBody
                action={can('Veterinarian') && inCare &&
                  <button className="btn btn-sm" onClick={() => setDialog('medication')}>+ Add Medication Plan</button>}
              >
                {data.meds.length === 0 ? <Empty>No medication plans.</Empty> : (
                  <table className="table">
                    <thead><tr><th>Medication</th><th>Dose</th><th>Every</th><th>Start</th><th>End</th><th /></tr></thead>
                    <tbody>
                      {data.meds.map((m) => (
                        <tr key={m.medication_plan_id}>
                          <td>{m.medication_name} {isActive(m) && <span className="badge tone-blue">Active</span>}</td>
                          <td>{m.dose_amount} {m.dose_unit}</td>
                          <td>{m.interval_hours} h</td>
                          <td>{formatDateTime(m.start_at)}</td>
                          <td>{m.end_at ? formatDateTime(m.end_at) : 'Ongoing'}</td>
                          <td>{clinical && isActive(m) && (
                            <button className="btn btn-xs" onClick={() => act(() =>
                              supabase.from('medication_plan').update({ end_at: new Date().toISOString() })
                                .eq('medication_plan_id', m.medication_plan_id))}>Stop</button>
                          )}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </TabBody>
            )}

            {tab === 'feeding' && (
              <TabBody
                action={clinical && inCare &&
                  <button className="btn btn-sm" onClick={() => setDialog('feeding')}>+ Add Feeding Schedule</button>}
              >
                {data.feeding.length === 0 ? <Empty>No feeding schedules.</Empty> : (
                  <table className="table">
                    <thead><tr><th>Food</th><th>Amount</th><th>Every</th><th>Start</th><th>End</th><th /></tr></thead>
                    <tbody>
                      {data.feeding.map((f) => (
                        <tr key={f.schedule_id}>
                          <td>{f.food_type} {isActive(f) && <span className="badge tone-blue">Active</span>}</td>
                          <td>{f.amount} {f.amount_unit}</td>
                          <td>{f.interval_hours} h</td>
                          <td>{formatDateTime(f.start_at)}</td>
                          <td>{f.end_at ? formatDateTime(f.end_at) : 'Ongoing'}</td>
                          <td>{clinical && isActive(f) && (
                            <button className="btn btn-xs" onClick={() => act(() =>
                              supabase.from('feeding_schedule').update({ end_at: new Date().toISOString() })
                                .eq('schedule_id', f.schedule_id))}>Stop</button>
                          )}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </TabBody>
            )}

            {tab === 'housing' && (
              <TabBody>
                <table className="table">
                  <thead><tr><th>Enclosure</th><th>Location</th><th>From</th><th>Until</th></tr></thead>
                  <tbody>
                    {data.housing.map((h) => (
                      <tr key={h.assignment_id}>
                        <td>{h.enclosure?.enclosure_name} {!h.end_at && <span className="badge tone-green">Current</span>}</td>
                        <td>{h.enclosure?.location}</td>
                        <td>{formatDateTime(h.start_at)}</td>
                        <td>{h.end_at ? formatDateTime(h.end_at) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabBody>
            )}

            {tab === 'case' && (
              <TabBody>
                <dl className="facts">
                  <div><dt>Intake date</dt><dd>{formatDate(rescue.intake_date)}</dd></div>
                  <div><dt>Date found</dt><dd>{formatDate(rescue.date_found)}</dd></div>
                  <div><dt>Initial weight</dt><dd>{rescue.initial_weight_grams ? `${rescue.initial_weight_grams} g` : '—'}</dd></div>
                  <div><dt>Found location</dt><dd>{rescue.found_location}</dd></div>
                  <div className="span-2"><dt>Rescue reason</dt><dd>{rescue.rescue_reason}</dd></div>
                  <div className="span-2"><dt>Initial condition</dt><dd>{rescue.initial_condition}</dd></div>
                  <div className="span-2"><dt>Finder</dt><dd><FinderContact caseId={rescue.case_id} allowed={intakeStaff} /></dd></div>
                </dl>
              </TabBody>
            )}
          </Card>
        </div>

        <aside className="stack">
          <Card title="Care team">
            {activeCare.length === 0 ? <p className="muted pad">No caregivers assigned.</p> : (
              <ul className="list">
                {activeCare.map((c) => (
                  <li key={c.staff_id}>
                    <strong>{c.staff_member?.first_name} {c.staff_member?.last_name}</strong>
                    <div className="muted small">{c.staff_member?.role} · since {formatDate(c.assigned_date)}</div>
                    {intakeStaff && (
                      <button className="btn btn-xs right" onClick={() => act(() =>
                        supabase.from('care_assignment').update({ end_date: todayISO() })
                          .eq('staff_id', c.staff_id).eq('animal_id', a.animal_id))}>End</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {intakeStaff && inCare && (
              <div className="pad"><button className="btn btn-block" onClick={() => setDialog('assign')}>+ Assign Staff</button></div>
            )}
          </Card>

          <Card title="Active medications">
            {activeMeds.length === 0 ? <p className="muted pad">None.</p> : (
              <ul className="list">
                {activeMeds.map((m) => (
                  <li key={m.medication_plan_id}>
                    <strong>{m.medication_name}</strong> · {m.dose_amount} {m.dose_unit}
                    <div className="muted small">Every {m.interval_hours} h · started {formatDate(m.start_at)}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {inCare && (intakeStaff || clinical) && (
            <Card title="Quick actions">
              <div className="pad stack-sm">
                {intakeStaff && <button className="btn btn-block" onClick={() => setDialog('move')}>Move Enclosure</button>}
                {can('Veterinarian') && <button className="btn btn-block" onClick={() => setDialog('medication')}>Add Medication Plan</button>}
                {clinical && !a.review_requested && (
                  <button className="btn btn-block" onClick={() => setDialog('review')}>Flag for Review</button>
                )}
                {clinical && <button className="btn btn-block" onClick={() => setDialog('outcome')}>Record Outcome</button>}
              </div>
            </Card>
          )}
        </aside>
      </div>

      {dialog === 'treatment' && staff && (
        <TreatmentDialog animalId={a.animal_id} staffId={staff.staff_id} minDate={a.intake_date}
          onClose={() => setDialog(null)} onDone={closeAndReload} />
      )}
      {dialog === 'medication' && <MedicationDialog animalId={a.animal_id} onClose={() => setDialog(null)} onDone={closeAndReload} />}
      {dialog === 'feeding' && <FeedingDialog animalId={a.animal_id} onClose={() => setDialog(null)} onDone={closeAndReload} />}
      {dialog === 'move' && (
        <MoveDialog animal={a} enclosures={data.enclosures} onClose={() => setDialog(null)} onDone={closeAndReload} />
      )}
      {dialog === 'outcome' && (
        <OutcomeDialog caseId={a.case_id} minDate={a.intake_date} isVet={can('Veterinarian')}
          onClose={() => setDialog(null)} onDone={closeAndReload} />
      )}
      {dialog === 'review' && (
        <ReviewDialog animal={a} onClose={() => setDialog(null)} onDone={closeAndReload} />
      )}
      {dialog === 'assign' && (
        <AssignDialog animalId={a.animal_id} staffList={data.staffList.filter((s) => !activeCare.some((c) => c.staff_id === s.staff_id))}
          onClose={() => setDialog(null)} onDone={closeAndReload} />
      )}
    </div>
  );
}

function TabBody({ action, children }: { action?: ReactNode; children: ReactNode }) {
  return (
    <div className="tab-body">
      {action && <div className="tab-actions">{action}</div>}
      {children}
    </div>
  );
}

/** Finder name/phone are hidden column-level; only Admin/Vet/Rehab may fetch them. */
function FinderContact({ caseId, allowed }: { caseId: number; allowed: boolean }) {
  const [contact, setContact] = useState<{ finder_name: string | null; finder_phone: string | null } | null>(null);
  const [error, setError] = useState('');
  if (!allowed) return <span className="muted">Hidden for your role</span>;
  if (contact) {
    if (!contact.finder_name && !contact.finder_phone) return <span className="muted">Not recorded</span>;
    return <span>{contact.finder_name ?? 'Unnamed'}{contact.finder_phone && ` · ${contact.finder_phone}`}</span>;
  }
  return (
    <>
      <button className="btn btn-xs" onClick={async () => {
        const { data, error } = await supabase.rpc('get_finder_contact', { p_case_id: caseId });
        if (error) setError(describeError(error));
        else setContact((data as { finder_name: string | null; finder_phone: string | null }[])[0] ?? { finder_name: null, finder_phone: null });
      }}>Show contact</button>
      {error && <span className="field-error"> {error}</span>}
    </>
  );
}

/** Shared dialog shell: runs submit(), shows DB errors, calls onDone on success. */
function FormDialog({ title, onClose, onDone, submit, children, submitLabel = 'Save' }: {
  title: string; onClose: () => void; onDone: () => void;
  submit: () => PromiseLike<{ error: unknown }>; children: ReactNode; submitLabel?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { error } = await submit();
    setBusy(false);
    if (error) setError(describeError(error as Error));
    else onDone();
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={onSubmit}>
        <div className="form-grid">{children}</div>
        <ErrorNote message={error} />
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}

function TreatmentDialog({ animalId, staffId, minDate, onClose, onDone }: {
  animalId: number; staffId: number; minDate: string; onClose: () => void; onDone: () => void;
}) {
  const [f, setF] = useState({ treatment_type: '', treatment_date: todayISO(), notes: '', follow_up_due_date: '' });
  return (
    <FormDialog title="Add treatment" onClose={onClose} onDone={onDone}
      submit={() => supabase.from('treatment').insert({
        animal_id: animalId,
        staff_id: staffId,
        treatment_type: f.treatment_type.trim(),
        treatment_date: f.treatment_date,
        notes: f.notes.trim() || null,
        follow_up_due_date: f.follow_up_due_date || null,
      })}>
      <Field label="Treatment type"><input required maxLength={50} value={f.treatment_type}
        onChange={(e) => setF({ ...f, treatment_type: e.target.value })} placeholder="e.g. Wing splint recheck" /></Field>
      <Field label="Date"><input type="date" required min={minDate} max={todayISO()} value={f.treatment_date}
        onChange={(e) => setF({ ...f, treatment_date: e.target.value })} /></Field>
      <Field label="Notes" wide><textarea maxLength={300} rows={3} value={f.notes}
        onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      <Field label="Follow-up due" hint="Optional"><input type="date" min={f.treatment_date} value={f.follow_up_due_date}
        onChange={(e) => setF({ ...f, follow_up_due_date: e.target.value })} /></Field>
    </FormDialog>
  );
}

function ScheduleFields({ f, setF }: {
  f: { start_at: string; end_at: string; interval_hours: string };
  setF: (patch: Partial<{ start_at: string; end_at: string; interval_hours: string }>) => void;
}) {
  return (
    <>
      <Field label="Every (hours)"><input type="number" required min={1} step={1} value={f.interval_hours}
        onChange={(e) => setF({ interval_hours: e.target.value })} /></Field>
      <Field label="Start"><input type="datetime-local" required value={f.start_at}
        onChange={(e) => setF({ start_at: e.target.value })} /></Field>
      <Field label="End" hint="Leave blank if ongoing"><input type="datetime-local" min={f.start_at} value={f.end_at}
        onChange={(e) => setF({ end_at: e.target.value })} /></Field>
    </>
  );
}

function MedicationDialog({ animalId, onClose, onDone }: { animalId: number; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ medication_name: '', dose_amount: '', dose_unit: 'mg', interval_hours: '24', start_at: nowLocal(), end_at: '' });
  return (
    <FormDialog title="Add medication plan" onClose={onClose} onDone={onDone}
      submit={() => supabase.from('medication_plan').insert({
        animal_id: animalId,
        medication_name: f.medication_name.trim(),
        dose_amount: Number(f.dose_amount),
        dose_unit: f.dose_unit.trim(),
        interval_hours: Number(f.interval_hours),
        start_at: toIso(f.start_at)!,
        end_at: toIso(f.end_at),
      })}>
      <Field label="Medication" wide><input required maxLength={100} value={f.medication_name}
        onChange={(e) => setF({ ...f, medication_name: e.target.value })} placeholder="e.g. Meloxicam" /></Field>
      <Field label="Dose"><input type="number" required min={0.001} step="any" value={f.dose_amount}
        onChange={(e) => setF({ ...f, dose_amount: e.target.value })} /></Field>
      <Field label="Unit"><input required maxLength={10} value={f.dose_unit}
        onChange={(e) => setF({ ...f, dose_unit: e.target.value })} /></Field>
      <ScheduleFields f={f} setF={(p) => setF({ ...f, ...p })} />
    </FormDialog>
  );
}

function FeedingDialog({ animalId, onClose, onDone }: { animalId: number; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ food_type: '', amount: '', amount_unit: 'g', interval_hours: '12', start_at: nowLocal(), end_at: '' });
  return (
    <FormDialog title="Add feeding schedule" onClose={onClose} onDone={onDone}
      submit={() => supabase.from('feeding_schedule').insert({
        animal_id: animalId,
        food_type: f.food_type.trim(),
        amount: Number(f.amount),
        amount_unit: f.amount_unit.trim(),
        interval_hours: Number(f.interval_hours),
        start_at: toIso(f.start_at)!,
        end_at: toIso(f.end_at),
      })}>
      <Field label="Food" wide><input required maxLength={80} value={f.food_type}
        onChange={(e) => setF({ ...f, food_type: e.target.value })} placeholder="e.g. Thawed mice" /></Field>
      <Field label="Amount"><input type="number" required min={0.01} step="any" value={f.amount}
        onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
      <Field label="Unit"><input required maxLength={10} value={f.amount_unit}
        onChange={(e) => setF({ ...f, amount_unit: e.target.value })} /></Field>
      <ScheduleFields f={f} setF={(p) => setF({ ...f, ...p })} />
    </FormDialog>
  );
}

function MoveDialog({ animal, enclosures, onClose, onDone }: {
  animal: AnimalOverview; enclosures: EnclosureOccupancy[]; onClose: () => void; onDone: () => void;
}) {
  const [target, setTarget] = useState('');
  return (
    <FormDialog title={`Move #${animal.animal_id}`} submitLabel="Move" onClose={onClose} onDone={onDone}
      submit={() => supabase.rpc('move_animal', { p_animal_id: animal.animal_id, p_enclosure_id: Number(target) })}>
      <Field label="New enclosure" wide hint={`Currently in ${animal.enclosure_name ?? 'no enclosure'}.`}>
        <select required value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="">Choose…</option>
          {enclosures.filter((e) => e.enclosure_id !== animal.enclosure_id).map((e) => (
            <option key={e.enclosure_id} value={e.enclosure_id} disabled={e.available <= 0}>
              {e.enclosure_name} — {e.occupied} of {e.capacity}{e.available <= 0 ? ' (full)' : ''}
            </option>
          ))}
        </select>
      </Field>
    </FormDialog>
  );
}

function OutcomeDialog({ caseId, minDate, isVet, onClose, onDone }: {
  caseId: number; minDate: string; isVet: boolean; onClose: () => void; onDone: () => void;
}) {
  const [f, setF] = useState({ type: 'Released', date: todayISO(), location: '', notes: '' });
  const needsLocation = f.type === 'Released' || f.type === 'Transferred';
  return (
    <FormDialog title="Record outcome" submitLabel="Record outcome" onClose={onClose} onDone={onDone}
      submit={() => supabase.rpc('record_outcome', {
        p_case_id: caseId,
        p_outcome_type: f.type,
        p_outcome_date: f.date,
        p_outcome_location: f.location.trim() || undefined,
        p_notes: f.notes.trim() || undefined,
      })}>
      <Field label="Outcome">
        <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
          {OUTCOME_TYPES.map((t) => (
            <option key={t} value={t} disabled={t === 'Euthanized' && !isVet}>
              {t}{t === 'Euthanized' && !isVet ? ' (veterinarian only)' : ''}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Date"><input type="date" required min={minDate} max={todayISO()} value={f.date}
        onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
      <Field label={needsLocation ? 'Location' : 'Location (optional)'} wide
        hint={needsLocation ? 'Required for state reporting.' : undefined}>
        <input required={needsLocation} maxLength={150} value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} />
      </Field>
      <Field label="Notes" wide><textarea rows={3} maxLength={300} value={f.notes}
        onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      <p className="muted small field-wide">
        This closes the case: the animal leaves its enclosure and its caregivers, medications and feedings end.
      </p>
    </FormDialog>
  );
}

function AssignDialog({ animalId, staffList, onClose, onDone }: {
  animalId: number; staffList: StaffMember[]; onClose: () => void; onDone: () => void;
}) {
  const [staffId, setStaffId] = useState('');
  return (
    <FormDialog title="Assign caregiver" submitLabel="Assign" onClose={onClose} onDone={onDone}
      submit={() => supabase.rpc('assign_caregiver', { p_staff_id: Number(staffId), p_animal_id: animalId })}>
      <Field label="Staff member" wide>
        <select required value={staffId} onChange={(e) => setStaffId(e.target.value)}>
          <option value="">Choose…</option>
          {staffList.map((s) => (
            <option key={s.staff_id} value={s.staff_id}>{s.first_name} {s.last_name} ({s.role})</option>
          ))}
        </select>
      </Field>
    </FormDialog>
  );
}

function ReviewDialog({ animal, onClose, onDone }: { animal: AnimalOverview; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState(animal.review_note ?? '');
  const editing = animal.review_requested;
  return (
    <FormDialog title={editing ? 'Edit review flag' : 'Flag for review'} submitLabel={editing ? 'Save' : 'Flag'}
      onClose={onClose} onDone={onDone}
      submit={() => supabase.from('animal')
        .update({ review_requested: true, review_note: note.trim() || null })
        .eq('animal_id', animal.animal_id)}>
      <Field label="What needs reviewing?" wide hint="Optional. Shown to everyone on this animal's page and in the list.">
        <textarea rows={3} maxLength={300} value={note} autoFocus
          onChange={(e) => setNote(e.target.value)} placeholder="e.g. Not eating since yesterday; please recheck wing" />
      </Field>
      <p className="muted small field-wide">
        The animal shows as Needs Review until a vet or rehabilitator marks it reviewed.
      </p>
    </FormDialog>
  );
}
