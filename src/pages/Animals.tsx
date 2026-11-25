import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { must, useLoad } from '../lib/useLoad';
import type { AnimalOverview } from '../lib/types';
import { ANIMAL_GROUPS } from '../lib/types';
import AnimalTable from '../components/AnimalTable';
import { Card, ErrorNote, Loading } from '../components/ui';

export default function Animals() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const [scope, setScope] = useState<'care' | 'all' | 'closed'>('care');
  const [group, setGroup] = useState('');

  const { data, error, loading } = useLoad(
    async () =>
      must(await supabase.from('animal_overview').select('*').order('animal_id', { ascending: false })) as AnimalOverview[],
    [],
  );

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase().replace(/^#/, '');
    return (data ?? []).filter((a) => {
      if (scope === 'care' && !a.in_care) return false;
      if (scope === 'closed' && a.in_care) return false;
      if (group && a.animal_group !== group) return false;
      if (!needle) return true;
      return [String(a.animal_id), a.common_name, a.scientific_name, a.enclosure_name, a.caregivers, a.identification_notes]
        .some((v) => v?.toLowerCase().includes(needle));
    });
  }, [data, q, scope, group]);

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
              placeholder="Filter by ID, species, enclosure…"
              value={q}
              onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {})}
              aria-label="Filter animals"
            />
            <select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)} aria-label="Scope">
              <option value="care">In care</option>
              <option value="closed">Discharged</option>
              <option value="all">All admissions</option>
            </select>
            <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Animal group">
              <option value="">All groups</option>
              {ANIMAL_GROUPS.map((g) => <option key={g}>{g}</option>)}
            </select>
          </>
        }
      >
        {loading && !data ? <Loading /> : error ? <ErrorNote message={error} /> : <AnimalTable rows={rows} />}
      </Card>
    </div>
  );
}
