import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { describeError, supabase } from '../lib/supabase';
import { must, useLoad } from '../lib/useLoad';
import { useAuth } from '../lib/auth';
import { ROLES, type Role, type StaffWorkload } from '../lib/types';
import { formatDate, initials } from '../lib/format';
import { Card, ErrorNote, Field, Loading, Modal, RoleBadge } from '../components/ui';

interface CareRow { animal_id: number; assigned_date: string; animal: { species: { common_name: string | null; scientific_name: string } | null } | null }
interface TreatmentRow { treatment_id: number; animal_id: number; treatment_type: string; treatment_date: string }

export default function Staff() {
  const { can, staff: me } = useAuth();
  const isAdmin = can('Admin');
  const [role, setRole] = useState('');
  const [sort, setSort] = useState<'name' | 'load'>('name');
  const [q, setQ] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editing, setEditing] = useState<StaffWorkload | 'new' | null>(null);

  const { data, error, loading, reload } = useLoad(
    async () => must(await supabase.from('staff_workload').select('*').order('last_name')) as StaffWorkload[],
    [],
  );

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = (data ?? []).filter((s) =>
      (!role || s.role === role) &&
      (!needle || `${s.first_name} ${s.last_name} ${s.email}`.toLowerCase().includes(needle)));
    return sort === 'load' ? [...list].sort((a, b) => b.active_animals - a.active_animals) : list;
  }, [data, role, sort, q]);

  const selected = (data ?? []).find((s) => s.staff_id === (selectedId ?? me?.staff_id)) ?? null;

  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote message={error} />;

  return (
    <div className="stack">
      <div className="page-title">
        <h1>Staff</h1>
        <span className="muted">{data?.length ?? 0} staff members · {new Set(data?.map((s) => s.role)).size} roles</span>
        <div className="right row">
          <input type="search" placeholder="Search staff…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search staff" />
          <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role">
            <option value="">All roles</option>
            {ROLES.map((r) => <option key={r}>{r}</option>)}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as 'name' | 'load')} aria-label="Sort">
            <option value="name">Sort: Name</option>
            <option value="load">Sort: Active animals</option>
          </select>
          {isAdmin && <button className="btn btn-primary" onClick={() => setEditing('new')}>+ Add Staff</button>}
        </div>
      </div>

      <div className="detail-grid">
        <Card>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Name</th><th>Role</th><th>Email</th><th>Active animals</th><th>Treatments (30 d)</th><th /></tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.staff_id} className={selected?.staff_id === s.staff_id ? 'selected' : ''}>
                    <td><span className="avatar sm">{initials(s.first_name, s.last_name)}</span> {s.first_name} {s.last_name}</td>
                    <td><RoleBadge role={s.role} /></td>
                    <td>{s.email}</td>
                    <td>{s.active_animals}</td>
                    <td>{s.treatments_last_30_days}</td>
                    <td className="nowrap">
                      <button className="btn btn-xs" onClick={() => setSelectedId(s.staff_id)}>View →</button>
                      {isAdmin && <button className="btn btn-xs" onClick={() => setEditing(s)}>Edit</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        {selected && <StaffPanel staff={selected} />}
      </div>

      {editing && (
        <StaffDialog staff={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); reload(); }} />
      )}
    </div>
  );
}

function StaffPanel({ staff }: { staff: StaffWorkload }) {
  const { can, staff: me } = useAuth();
  const canOpen = can('Admin') || me?.staff_id === staff.staff_id;
  const { data } = useLoad(async () => {
    const [care, treatments] = await Promise.all([
      supabase.from('care_assignment')
        .select('animal_id, assigned_date, animal(species(common_name, scientific_name))')
        .eq('staff_id', staff.staff_id).is('end_date', null).order('assigned_date', { ascending: false }),
      supabase.from('treatment').select('treatment_id, animal_id, treatment_type, treatment_date')
        .eq('staff_id', staff.staff_id).order('treatment_date', { ascending: false }).limit(5),
    ]);
    return { care: must(care) as unknown as CareRow[], treatments: must(treatments) as TreatmentRow[] };
  }, [staff.staff_id]);

  return (
    <aside className="stack">
      <Card>
        <div className="pad row">
          <span className="avatar lg">{initials(staff.first_name, staff.last_name)}</span>
          <div>
            <strong>{staff.first_name} {staff.last_name}</strong>
            <div><RoleBadge role={staff.role} /></div>
          </div>
          {canOpen && (
            <Link to={me?.staff_id === staff.staff_id ? '/profile' : `/staff/${staff.staff_id}`} className="btn btn-xs right">
              Full profile →
            </Link>
          )}
        </div>
        <div className="pad small"><span className="muted">Email</span><br />{staff.email}</div>
      </Card>
      <Card title="Current care assignments">
        {!data ? <Loading /> : data.care.length === 0 ? <p className="muted pad">None.</p> : (
          <ul className="list">
            {data.care.map((c) => (
              <li key={c.animal_id}>
                <Link to={`/animals/${c.animal_id}`}>#{c.animal_id} {c.animal?.species?.common_name ?? c.animal?.species?.scientific_name}</Link>
                <span className="right muted small">since {formatDate(c.assigned_date)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="Recent treatments logged">
        {!data ? <Loading /> : data.treatments.length === 0 ? <p className="muted pad">None.</p> : (
          <ul className="list">
            {data.treatments.map((t) => (
              <li key={t.treatment_id}>
                {t.treatment_type} — <Link to={`/animals/${t.animal_id}`}>#{t.animal_id}</Link>
                <div className="muted small">{formatDate(t.treatment_date)}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </aside>
  );
}

export function StaffDialog({ staff, onClose, onDone }: { staff: StaffWorkload | null; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({
    first_name: staff?.first_name ?? '', last_name: staff?.last_name ?? '',
    role: (staff?.role ?? 'Volunteer') as Role, email: staff?.email ?? '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const row = { first_name: f.first_name.trim(), last_name: f.last_name.trim(), role: f.role, email: f.email.trim().toLowerCase() };
    const { error } = staff
      ? await supabase.from('staff_member').update(row).eq('staff_id', staff.staff_id)
      : await supabase.from('staff_member').insert(row);
    setBusy(false);
    if (error) setError(error.code === '23505' ? 'A staff member with that email already exists.' : describeError(error));
    else onDone();
  }

  return (
    <Modal title={staff ? `Edit ${staff.first_name} ${staff.last_name}` : 'Add staff member'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field label="First name"><input required maxLength={50} value={f.first_name}
            onChange={(e) => setF({ ...f, first_name: e.target.value })} /></Field>
          <Field label="Last name"><input required maxLength={50} value={f.last_name}
            onChange={(e) => setF({ ...f, last_name: e.target.value })} /></Field>
          <Field label="Role">
            <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
              {ROLES.map((r) => <option key={r}>{r}</option>)}
            </select>
          </Field>
          <Field label="Email" hint="They sign in with this address.">
            <input type="email" required maxLength={254} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </Field>
        </div>
        <ErrorNote message={error} />
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>Save</button>
        </div>
      </form>
    </Modal>
  );
}
