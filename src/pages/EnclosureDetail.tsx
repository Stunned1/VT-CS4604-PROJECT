import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { must, useLoad } from '../lib/useLoad';
import { useAuth } from '../lib/auth';
import type { AnimalOverview, EnclosureOccupancy } from '../lib/types';
import { formatDateTime, speciesLabel } from '../lib/format';
import AnimalTable from '../components/AnimalTable';
import { Card, Empty, ErrorNote, Loading, OccupancyBar } from '../components/ui';
import { EnclosureDialog } from './Enclosures';

interface PastStay {
  assignment_id: number;
  animal_id: number;
  start_at: string;
  end_at: string;
  animal: { species: { common_name: string | null; scientific_name: string } | null } | null;
}

const daysBetween = (from: string, to: string) =>
  Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86_400_000));

export default function EnclosureDetail() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);

  const { data, error, loading, reload } = useLoad(async () => {
    const enclosure = must(
      await supabase.from('enclosure_occupancy').select('*').eq('enclosure_id', id).maybeSingle(),
    ) as EnclosureOccupancy | null;
    if (!enclosure) return null;
    const [current, past] = await Promise.all([
      // animal_overview.enclosure_id is the animal's *current* (open) housing assignment.
      supabase.from('animal_overview').select('*').eq('enclosure_id', id).order('intake_date', { ascending: false }),
      supabase
        .from('housing_assignment')
        .select('assignment_id, animal_id, start_at, end_at, animal(species(common_name, scientific_name))')
        .eq('enclosure_id', id)
        .not('end_at', 'is', null)
        .order('end_at', { ascending: false })
        .limit(100),
    ]);
    return {
      enclosure,
      current: must(current) as AnimalOverview[],
      past: must(past) as unknown as PastStay[],
    };
  }, [id]);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote message={error} />;
  if (!data) return <Empty>Enclosure not found. <Link to="/enclosures">Back to enclosures</Link></Empty>;

  const { enclosure: e, current, past } = data;
  const full = e.available <= 0;
  const high = !full && e.occupied / e.capacity >= 0.75;

  return (
    <div className="stack">
      <div className="crumbs">
        <Link to="/">Dashboard</Link> / <Link to="/enclosures">Enclosures</Link> / {e.enclosure_name}
      </div>

      <div className="page-title">
        <h1>{e.enclosure_name}</h1>
        <span className="muted">{e.enclosure_type} · {e.location}</span>
        {full && <span className="badge tone-red">Full</span>}
        {can('Admin') && (
          <div className="right row">
            <button className="btn" onClick={() => setEditing(true)}>Edit Enclosure</button>
          </div>
        )}
      </div>

      <div className="stats">
        <div className="stat">
          <span>Housed now</span>
          <strong className={full ? 'tone-text-red' : high ? 'overdue-count' : ''}>
            {e.occupied}<span className="stat-denominator">/{e.capacity}</span>
          </strong>
          <OccupancyBar occupied={e.occupied} capacity={e.capacity} />
        </div>
        <div className="stat"><span>Free spaces</span><strong>{e.available}</strong></div>
        <div className="stat"><span>Capacity</span><strong>{e.capacity}</strong></div>
        <div className="stat"><span>Past stays</span><strong>{past.length}</strong></div>
      </div>

      <Card title={`Animals in ${e.enclosure_name}`}>
        <AnimalTable rows={current} />
      </Card>

      <Card title="Past residents">
        {past.length === 0 ? (
          <Empty>No animals have left this enclosure yet.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Animal ID</th><th>Species</th><th>Moved in</th><th>Moved out</th><th>Stay</th></tr>
              </thead>
              <tbody>
                {past.map((p) => (
                  <tr
                    key={p.assignment_id}
                    className="row-link"
                    onClick={(ev) => {
                      if ((ev.target as HTMLElement).closest('a')) return;
                      navigate(`/animals/${p.animal_id}`);
                    }}
                  >
                    <td><Link to={`/animals/${p.animal_id}`} className="id-link">#{p.animal_id}</Link></td>
                    <td>{speciesLabel(p.animal?.species?.common_name, p.animal?.species?.scientific_name)}</td>
                    <td>{formatDateTime(p.start_at)}</td>
                    <td>{formatDateTime(p.end_at)}</td>
                    <td>{daysBetween(p.start_at, p.end_at)} d</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editing && (
        <EnclosureDialog
          enclosure={e}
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
