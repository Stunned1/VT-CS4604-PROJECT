import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { must, useLoad } from '../lib/useLoad';
import type { AnimalOverview, EnclosureOccupancy, StaffMember } from '../lib/types';
import { ANIMAL_GROUPS, CARE_STATUSES } from '../lib/types';
import AnimalTable from '../components/AnimalTable';
import { Card, ErrorNote, Loading } from '../components/ui';

type Scope = 'care' | 'closed' | 'all';
interface CareLink { staff_id: number; animal_id: number; end_date: string | null }

const UNASSIGNED = 'none';

export default function Animals() {
  // Filters live in the URL so a filtered list can be bookmarked or linked to
  // (e.g. /animals?enclosure=3 or /animals?caregiver=2).
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const scope = (params.get('scope') as Scope | null) ?? 'care';
  const group = params.get('group') ?? '';
  const enclosure = params.get('enclosure') ?? '';
  const caregiver = params.get('caregiver') ?? '';
  const status = params.get('status') ?? '';

  function setParam(key: string, value: string, fallback = '') {
    const next = new URLSearchParams(params);
    if (value && value !== fallback) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  const { data, error, loading } = useLoad(async () => {
    const [animals, enclosures, staff, care] = await Promise.all([
      supabase.from('animal_overview').select('*').order('animal_id', { ascending: false }),
      supabase.from('enclosure_occupancy').select('enclosure_id, enclosure_name, occupied').order('enclosure_name'),
      supabase.from('staff_member').select('staff_id, first_name, last_name, role').order('first_name'),
      supabase.from('care_assignment').select('staff_id, animal_id, end_date'),
    ]);
    return {
      animals: must(animals) as AnimalOverview[],
      enclosures: must(enclosures) as Pick<EnclosureOccupancy, 'enclosure_id' | 'enclosure_name' | 'occupied'>[],
      staff: must(staff) as Pick<StaffMember, 'staff_id' | 'first_name' | 'last_name' | 'role'>[],
      care: must(care) as CareLink[],
    };
  }, []);

  // Which animals each staff member cares for. An animal still in care counts
  // only for its current caregivers; a discharged one for anyone who cared for it.
  const caredBy = useMemo(() => {
    const byStaff = new Map<number, Set<number>>();
    const hasActive = new Set<number>();
    const inCare = new Set((data?.animals ?? []).filter((a) => a.in_care).map((a) => a.animal_id));
    for (const c of data?.care ?? []) {
      const counts = c.end_date === null || !inCare.has(c.animal_id);
      if (!counts) continue;
      if (c.end_date === null) hasActive.add(c.animal_id);
      if (!byStaff.has(c.staff_id)) byStaff.set(c.staff_id, new Set());
      byStaff.get(c.staff_id)!.add(c.animal_id);
    }
    return { byStaff, hasActive };
  }, [data]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase().replace(/^#/, '');
    return (data?.animals ?? []).filter((a) => {
      if (scope === 'care' && !a.in_care) return false;
      if (scope === 'closed' && a.in_care) return false;
      if (group && a.animal_group !== group) return false;
      if (status === 'review' ? !a.needs_review : status && a.status !== status) return false;
      if (enclosure && String(a.enclosure_id) !== enclosure) return false;
      if (caregiver === UNASSIGNED) {
        if (!a.in_care || caredBy.hasActive.has(a.animal_id)) return false;
      } else if (caregiver && !caredBy.byStaff.get(Number(caregiver))?.has(a.animal_id)) {
        return false;
      }
      if (!needle) return true;
      return [String(a.animal_id), a.common_name, a.scientific_name, a.enclosure_name, a.caregivers, a.identification_notes]
        .some((v) => v?.toLowerCase().includes(needle));
    });
  }, [data, q, scope, group, status, enclosure, caregiver, caredBy]);

  const anyFilter = q || scope !== 'care' || status || group || enclosure || caregiver;

  return (
    <div className="stack">
      <div className="page-title">
        <h1>Animals</h1>
        <span className="muted">{rows.length} shown</span>
      </div>
      <Card
        actions={
          <>
            <input
              type="search"
              className="filter-search"
              placeholder="Search ID, species, notes…"
              value={q}
              onChange={(e) => setParam('q', e.target.value)}
              aria-label="Search animals"
            />
            <select value={scope} onChange={(e) => setParam('scope', e.target.value, 'care')} aria-label="Status">
              <option value="care">In care</option>
              <option value="closed">Discharged</option>
              <option value="all">All admissions</option>
            </select>
            <select value={status} onChange={(e) => setParam('status', e.target.value)} aria-label="Care status">
              <option value="">All statuses</option>
              {CARE_STATUSES.map((s) => <option key={s}>{s}</option>)}
              <option value="review">Needs Review</option>
            </select>
            <select value={group} onChange={(e) => setParam('group', e.target.value)} aria-label="Animal group">
              <option value="">All groups</option>
              {ANIMAL_GROUPS.map((g) => <option key={g}>{g}</option>)}
            </select>
            <select value={enclosure} onChange={(e) => setParam('enclosure', e.target.value)} aria-label="Enclosure">
              <option value="">All enclosures</option>
              {data?.enclosures.map((e) => (
                <option key={e.enclosure_id} value={e.enclosure_id}>{e.enclosure_name} ({e.occupied})</option>
              ))}
            </select>
            <select value={caregiver} onChange={(e) => setParam('caregiver', e.target.value)} aria-label="Caregiver">
              <option value="">All caregivers</option>
              <option value={UNASSIGNED}>Unassigned</option>
              {data?.staff.filter((s) => s.role !== 'Admin').map((s) => (
                <option key={s.staff_id} value={s.staff_id}>{s.first_name} {s.last_name}</option>
              ))}
            </select>
            {anyFilter && (
              <button className="btn btn-xs" onClick={() => setParams({}, { replace: true })}>Clear</button>
            )}
          </>
        }
      >
        {loading && !data ? <Loading /> : error ? <ErrorNote message={error} /> : <AnimalTable rows={rows} />}
      </Card>
    </div>
  );
}
