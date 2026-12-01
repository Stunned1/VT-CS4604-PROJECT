import { Link, useNavigate } from 'react-router-dom';
import type { AnimalOverview } from '../lib/types';
import { formatDate, sexLabel } from '../lib/format';
import { Empty, NeedsReviewFlag, StatusBadge } from './ui';

export default function AnimalTable({ rows }: { rows: AnimalOverview[] }) {
  const navigate = useNavigate();
  if (rows.length === 0) return <Empty>No animals match.</Empty>;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Animal ID</th>
            <th>Species</th>
            <th>Age / Sex</th>
            <th>Enclosure</th>
            <th>Caregiver</th>
            <th>Intake date</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr
              key={a.animal_id}
              className="row-link"
              onClick={(e) => {
                // Real links inside the row (ID, name) keep their own behavior,
                // e.g. Cmd/Ctrl-click opening a new tab.
                if ((e.target as HTMLElement).closest('a')) return;
                navigate(`/animals/${a.animal_id}`);
              }}
            >
              <td><Link to={`/animals/${a.animal_id}`} className="id-link">#{a.animal_id}</Link></td>
              <td>
                <Link to={`/animals/${a.animal_id}`} className="plain-link">{a.common_name ?? a.scientific_name}</Link>{' '}
                <em className="sci">{a.scientific_name}</em>
              </td>
              <td>{a.age_group} / {sexLabel(a.sex)}</td>
              <td>
                {a.enclosure_id ? (
                  <Link to={`/enclosures/${a.enclosure_id}`} className="plain-link">{a.enclosure_name}</Link>
                ) : '—'}
              </td>
              <td>{a.caregivers ?? <span className="muted">Unassigned</span>}</td>
              <td>{formatDate(a.intake_date)}</td>
              <td>
                <span className="badge-stack">
                  <StatusBadge status={a.status} />
                  {a.needs_review && <NeedsReviewFlag animal={a} />}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
