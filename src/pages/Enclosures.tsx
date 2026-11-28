import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { describeError, supabase } from '../lib/supabase';
import { must, useLoad } from '../lib/useLoad';
import { useAuth } from '../lib/auth';
import type { EnclosureOccupancy } from '../lib/types';
import { ErrorNote, Field, Loading, Modal, OccupancyBar } from '../components/ui';

export default function Enclosures() {
  const { can } = useAuth();
  const isAdmin = can('Admin');
  const [type, setType] = useState('');
  const [location, setLocation] = useState('');
  const [editing, setEditing] = useState<EnclosureOccupancy | 'new' | null>(null);

  const { data, error, loading, reload } = useLoad(
    async () => must(await supabase.from('enclosure_occupancy').select('*').order('enclosure_name')) as EnclosureOccupancy[],
    [],
  );

  const rows = useMemo(
    () => (data ?? []).filter((e) => (!type || e.enclosure_type === type) && (!location || e.location === location)),
    [data, type, location],
  );
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote message={error} />;
  if (!data) return null;

  const types = [...new Set(data.map((e) => e.enclosure_type))].sort();
  const locations = [...new Set(data.map((e) => e.location))].sort();
  const used = data.reduce((n, e) => n + e.occupied, 0);
  const total = data.reduce((n, e) => n + e.capacity, 0);

  return (
    <div className="stack">
      <div className="page-title">
        <h1>Enclosures</h1>
        <span className="muted">{data.length} enclosures · {used} of {total} spaces occupied</span>
        <div className="right row">
          <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
            <option value="">All types</option>
            {types.map((t) => <option key={t}>{t}</option>)}
          </select>
          <select value={location} onChange={(e) => setLocation(e.target.value)} aria-label="Location">
            <option value="">All locations</option>
            {locations.map((l) => <option key={l}>{l}</option>)}
          </select>
          {isAdmin && <button className="btn btn-primary" onClick={() => setEditing('new')}>+ Add Enclosure</button>}
        </div>
      </div>

      <div className="card-grid">
        {rows.map((e, i) => (
          <div key={e.enclosure_id} className="tile">
            <div className="row">
              <span className="tile-num">{String(i + 1).padStart(2, '0')}</span>
              {e.available <= 0 && <span className="badge tone-red right">Full</span>}
            </div>
            <div className={`tile-display ${e.available <= 0 ? 'is-full' : e.occupied / e.capacity >= 0.75 ? 'is-high' : ''}`}>
              {e.occupied}<span>/{e.capacity}</span>
            </div>
            {/* The name link stretches over the whole tile (see .tile-link), so the tile is one big link. */}
            <Link to={`/enclosures/${e.enclosure_id}`} className="tile-title tile-link">{e.enclosure_name}</Link>
            <div className="tile-label">{e.enclosure_type} · {e.location}</div>
            <OccupancyBar occupied={e.occupied} capacity={e.capacity} />
            <div className="tile-occupants">{e.occupants ?? 'Empty'}</div>
            {isAdmin && <button className="btn btn-xs" onClick={() => setEditing(e)}>Edit</button>}
          </div>
        ))}
        {isAdmin && (
          <button className="add-tile" onClick={() => setEditing('new')}>+ Add Enclosure</button>
        )}
      </div>

      {editing && (
        <EnclosureDialog
          enclosure={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

export function EnclosureDialog({ enclosure, onClose, onDone }: {
  enclosure: EnclosureOccupancy | null; onClose: () => void; onDone: () => void;
}) {
  const [f, setF] = useState({
    enclosure_name: enclosure?.enclosure_name ?? '',
    enclosure_type: enclosure?.enclosure_type ?? '',
    location: enclosure?.location ?? '',
    capacity: String(enclosure?.capacity ?? 4),
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const row = {
      enclosure_name: f.enclosure_name.trim(),
      enclosure_type: f.enclosure_type.trim(),
      location: f.location.trim(),
      capacity: Number(f.capacity),
    };
    const { error } = enclosure
      ? await supabase.from('enclosure').update(row).eq('enclosure_id', enclosure.enclosure_id)
      : await supabase.from('enclosure').insert(row);
    setBusy(false);
    if (error) setError(describeError(error));
    else onDone();
  }

  return (
    <Modal title={enclosure ? `Edit ${enclosure.enclosure_name}` : 'Add enclosure'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field label="Name" wide><input required maxLength={50} value={f.enclosure_name}
            onChange={(e) => setF({ ...f, enclosure_name: e.target.value })} /></Field>
          <Field label="Type"><input required maxLength={40} value={f.enclosure_type}
            onChange={(e) => setF({ ...f, enclosure_type: e.target.value })} placeholder="e.g. Outdoor flight cage" /></Field>
          <Field label="Location"><input required maxLength={100} value={f.location}
            onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="e.g. North Yard" /></Field>
          <Field label="Capacity" hint={enclosure ? `${enclosure.occupied} currently housed` : undefined}>
            <input type="number" required min={Math.max(1, enclosure?.occupied ?? 1)} step={1} value={f.capacity}
              onChange={(e) => setF({ ...f, capacity: e.target.value })} />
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
