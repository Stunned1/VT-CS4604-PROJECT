import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { must, useLoad } from '../lib/useLoad';
import type { AnimalOverview, EnclosureOccupancy, FollowUp } from '../lib/types';
import { ANIMAL_GROUPS } from '../lib/types';
import { formatDate } from '../lib/format';
import AnimalTable from '../components/AnimalTable';
import { Card, ErrorNote, Loading } from '../components/ui';

export default function Home() {
  const [group, setGroup] = useState('');
  const [enclosure, setEnclosure] = useState('');

  const { data, error, loading } = useLoad(async () => {
    const [animals, enclosures, followUps] = await Promise.all([
      supabase.from('animal_overview').select('*').eq('in_care', true).order('intake_date', { ascending: false }),
      supabase.from('enclosure_occupancy').select('*').order('enclosure_name'),
      supabase.from('upcoming_follow_ups').select('*').order('follow_up_due_date').limit(8),
    ]);
    return {
      animals: must(animals) as AnimalOverview[],
      enclosures: must(enclosures) as EnclosureOccupancy[],
      followUps: must(followUps) as FollowUp[],
    };
  }, []);

  const filtered = useMemo(
    () =>
      (data?.animals ?? []).filter(
        (a) => (!group || a.animal_group === group) && (!enclosure || String(a.enclosure_id) === enclosure),
      ),
    [data, group, enclosure],
  );

  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote message={error} />;
  if (!data) return null;

  const nearCapacity = data.enclosures.filter((e) => e.occupied / e.capacity >= 0.75).length;
  const overdue = data.followUps.filter((f) => f.is_overdue).length;

  return (
    <div className="stack">
      <div className="page-title">
        <h1>Overview</h1>
        <span className="muted">{formatDate(new Date().toISOString())}</span>
      </div>

      <div className="stats">
        <div className="stat"><span>Active cases</span><strong>{data.animals.length}</strong></div>
        <div className="stat"><span>Animals in care</span><strong>{data.enclosures.reduce((n, e) => n + e.occupied, 0)}</strong></div>
        <div className="stat"><span>Enclosures near capacity</span><strong className={nearCapacity ? 'overdue-count' : ''}>{nearCapacity}</strong></div>
        <div className="stat"><span>Overdue follow-ups</span><strong className={overdue ? 'overdue-count' : ''}>{overdue}</strong></div>
      </div>

      <Card
        title="Current animals"
        actions={
          <>
            <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Filter by group">
              <option value="">All groups</option>
              {ANIMAL_GROUPS.map((g) => <option key={g}>{g}</option>)}
            </select>
            <select value={enclosure} onChange={(e) => setEnclosure(e.target.value)} aria-label="Filter by enclosure">
              <option value="">All enclosures</option>
              {data.enclosures.map((e) => <option key={e.enclosure_id} value={e.enclosure_id}>{e.enclosure_name}</option>)}
            </select>
          </>
        }
      >
        <AnimalTable rows={filtered} />
      </Card>

      <Card title="Upcoming treatment follow-ups">
        {data.followUps.length === 0 ? (
          <p className="muted pad">No open follow-ups.</p>
        ) : (
          <ul className="list">
            {data.followUps.map((f) => (
              <li key={f.treatment_id}>
                <Link to={`/animals/${f.animal_id}`}>#{f.animal_id} {f.species_name}</Link> — {f.treatment_type}
                <span className={f.is_overdue ? 'right warn-text' : 'right muted'}>
                  {f.is_overdue ? 'Overdue · ' : 'Due '}{formatDate(f.follow_up_due_date)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
