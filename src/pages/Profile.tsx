import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { describeError, supabase } from '../lib/supabase';
import { must, useLoad } from '../lib/useLoad';
import { useAuth } from '../lib/auth';
import { switchTheme, useTheme } from '../lib/theme';
import type { AnimalOverview, StaffWorkload } from '../lib/types';
import { formatDate, initials, speciesLabel } from '../lib/format';
import AnimalTable from '../components/AnimalTable';
import { Card, Empty, ErrorNote, Field, Loading } from '../components/ui';
import { StaffDialog } from './Staff';

interface TreatmentRow {
  treatment_id: number;
  animal_id: number;
  treatment_type: string;
  treatment_date: string;
  notes: string | null;
  follow_up_due_date: string | null;
  follow_up_completed_at: string | null;
}

/**
 * /profile        -> the signed-in staff member (profile + settings)
 * /staff/:id      -> any staff member's profile; admins only (or yourself)
 */
export default function Profile() {
  const params = useParams();
  const { staff: me, can } = useAuth();
  const navigate = useNavigate();
  const isAdmin = can('Admin');
  const staffId = params.id ? Number(params.id) : me!.staff_id;
  const isSelf = staffId === me?.staff_id;
  const [editing, setEditing] = useState(false);

  const allowed = isSelf || isAdmin;

  const { data, error, loading, reload } = useLoad(async () => {
    if (!allowed) return null;
    const [person, care, treatments] = await Promise.all([
      supabase.from('staff_workload').select('*').eq('staff_id', staffId).maybeSingle(),
      supabase.from('care_assignment').select('animal_id').eq('staff_id', staffId).is('end_date', null),
      supabase.from('treatment')
        .select('treatment_id, animal_id, treatment_type, treatment_date, notes, follow_up_due_date, follow_up_completed_at')
        .eq('staff_id', staffId)
        .order('treatment_date', { ascending: false })
        .order('treatment_id', { ascending: false })
        .limit(20),
    ]);
    const careIds = (must(care) as { animal_id: number }[]).map((c) => c.animal_id);
    const treatmentRows = must(treatments) as TreatmentRow[];
    const ids = [...new Set([...careIds, ...treatmentRows.map((t) => t.animal_id)])];
    const animals = ids.length
      ? (must(await supabase.from('animal_overview').select('*').in('animal_id', ids)) as AnimalOverview[])
      : [];
    const byId = new Map(animals.map((a) => [a.animal_id, a]));
    return {
      person: must(person) as StaffWorkload | null,
      // Only animals still in care count as current assignments.
      caring: careIds.map((id) => byId.get(id)).filter((a): a is AnimalOverview => !!a && a.in_care),
      treatments: treatmentRows,
      byId,
    };
  }, [staffId, allowed]);

  if (!allowed) {
    return <Empty>Only admins can view other staff members' profiles. <Link to="/profile">Go to your profile</Link></Empty>;
  }
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote message={error} />;
  if (!data?.person) return <Empty>Staff member not found. <Link to="/staff">Back to staff</Link></Empty>;

  const p = data.person;

  return (
    <div className="stack">
      <div className="crumbs">
        <Link to="/">Dashboard</Link> / {isSelf ? 'My profile' : <><Link to="/staff">Staff</Link> / {p.first_name} {p.last_name}</>}
      </div>

      <div className="profile-head">
        <span className="avatar xl">{initials(p.first_name, p.last_name)}</span>
        <div>
          <div className="eyebrow">{isSelf ? 'My profile' : `Staff #${p.staff_id}`}</div>
          <h1>{p.first_name} {p.last_name}</h1>
          <div className="row">
            <span className={`badge role-${p.role.toLowerCase()}`}>{p.role}</span>
            <span className="muted small">{p.email}</span>
          </div>
        </div>
        {isAdmin && (
          <div className="right">
            <button className="btn" onClick={() => setEditing(true)}>Edit Staff Member</button>
          </div>
        )}
      </div>

      <div className="stats">
        <div className="stat"><span>Animals in care</span><strong>{p.active_animals}</strong></div>
        <div className="stat"><span>Treatments, last 30 days</span><strong>{p.treatments_last_30_days}</strong></div>
        <div className="stat"><span>Last treatment</span><strong className="stat-small">{formatDate(p.last_treatment_date)}</strong></div>
      </div>

      <div className={isSelf ? 'detail-grid' : ''}>
        <div className="stack">
          <Card title={isSelf ? 'My animals' : 'Current care assignments'}>
            <AnimalTable rows={data.caring} />
          </Card>

          <Card title="Recent treatments logged">
            {data.treatments.length === 0 ? <Empty>No treatments logged.</Empty> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Date</th><th>Animal</th><th>Treatment</th><th>Notes</th><th>Follow-up</th></tr></thead>
                  <tbody>
                    {data.treatments.map((t) => {
                      const a = data.byId.get(t.animal_id);
                      return (
                        <tr
                          key={t.treatment_id}
                          className="row-link"
                          onClick={(ev) => {
                            if ((ev.target as HTMLElement).closest('a')) return;
                            navigate(`/animals/${t.animal_id}`);
                          }}
                        >
                          <td>{formatDate(t.treatment_date)}</td>
                          <td>
                            <Link to={`/animals/${t.animal_id}`} className="id-link">#{t.animal_id}</Link>{' '}
                            <span className="muted">{speciesLabel(a?.common_name, a?.scientific_name)}</span>
                          </td>
                          <td>{t.treatment_type}</td>
                          <td>{t.notes ?? '—'}</td>
                          <td>
                            {!t.follow_up_due_date ? '—'
                              : t.follow_up_completed_at ? <span className="muted">Done</span>
                              : formatDate(t.follow_up_due_date)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        {isSelf && <Settings />}
      </div>

      {editing && (
        <StaffDialog
          staff={p}
          onClose={() => setEditing(false)}
          onDone={() => {
            setEditing(false);
            reload();
          }}
        />
      )}
    </div>
  );
}

function Settings() {
  const theme = useTheme();
  const { signOut, can } = useAuth();
  return (
    <aside className="stack">
      <Card title="Appearance">
        <div className="pad">
          <div className="segmented" role="radiogroup" aria-label="Theme">
            {(['dark', 'light'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={theme === t}
                className={theme === t ? 'active' : ''}
                onClick={() => switchTheme(t)}
              >
                {t === 'dark' ? '● Dark' : '○ Light'}
              </button>
            ))}
          </div>
        </div>
      </Card>

      <Card title="Password">
        <PasswordForm />
      </Card>

      <Card title="Account">
        <div className="pad stack-sm">
          <p className="muted small">
            {can('Admin')
              ? 'Your name, role and email are edited from the button at the top of this page.'
              : 'To change your name, role or email, ask an admin.'}
          </p>
          <button className="btn btn-block" onClick={signOut}>Sign out</button>
        </div>
      </Card>
    </aside>
  );
}

function PasswordForm() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const mismatch = confirm.length > 0 && confirm !== password;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (mismatch) return;
    setBusy(true);
    setError('');
    setDone(false);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(describeError(error));
    setDone(true);
    setPassword('');
    setConfirm('');
  }

  return (
    <form onSubmit={submit}>
      <div className="form-grid single">
        <Field label="New password" hint="At least 8 characters.">
          <input type="password" autoComplete="new-password" required minLength={8} value={password}
            onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Confirm password" error={mismatch ? 'Passwords do not match.' : undefined}>
          <input type="password" autoComplete="new-password" required minLength={8} value={confirm}
            onChange={(e) => setConfirm(e.target.value)} />
        </Field>
      </div>
      <ErrorNote message={error} />
      {done && <div className="info-note settings-note">Password updated.</div>}
      <div className="form-actions">
        <button className="btn btn-primary" disabled={busy || mismatch}>{busy ? 'Saving…' : 'Update password'}</button>
      </div>
    </form>
  );
}
