import { supabase } from '../lib/supabase';
import { must, useLoad } from '../lib/useLoad';
import type { OutcomeSummary } from '../lib/types';
import { Card, ErrorNote, Loading } from '../components/ui';

export default function Reports() {
  const { data, error, loading } = useLoad(async () => {
    const [summary, reasons] = await Promise.all([
      supabase.from('outcome_summary').select('*').order('total_cases', { ascending: false }),
      supabase.from('rescue_case').select('rescue_reason'),
    ]);
    const counts = new Map<string, number>();
    for (const r of must(reasons) as { rescue_reason: string }[]) {
      counts.set(r.rescue_reason, (counts.get(r.rescue_reason) ?? 0) + 1);
    }
    return {
      summary: must(summary) as OutcomeSummary[],
      reasons: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
    };
  }, []);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote message={error} />;
  if (!data) return null;

  const t = data.summary.reduce(
    (acc, r) => ({
      total: acc.total + r.total_cases, closed: acc.closed + r.closed_cases, released: acc.released + r.released,
      transferred: acc.transferred + r.transferred, died: acc.died + r.died,
    }),
    { total: 0, closed: 0, released: 0, transferred: 0, died: 0 },
  );

  return (
    <div className="stack">
      <div className="page-title"><h1>Reports</h1><span className="muted">Outcomes across all admissions</span></div>
      <Card title="Outcomes by animal group">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Group</th><th>Admissions</th><th>Closed</th><th>Released</th><th>Transferred</th><th>Died / euthanized</th><th>Release rate</th><th>Avg. days in care</th></tr>
            </thead>
            <tbody>
              {data.summary.map((r) => (
                <tr key={r.animal_group}>
                  <td>{r.animal_group}</td><td>{r.total_cases}</td><td>{r.closed_cases}</td><td>{r.released}</td>
                  <td>{r.transferred}</td><td>{r.died}</td>
                  <td>{r.release_rate_pct == null ? '—' : `${r.release_rate_pct}%`}</td>
                  <td>{r.avg_days_in_care ?? '—'}</td>
                </tr>
              ))}
              <tr className="total-row">
                <td>All</td><td>{t.total}</td><td>{t.closed}</td><td>{t.released}</td><td>{t.transferred}</td><td>{t.died}</td>
                <td>{t.closed ? `${Math.round((1000 * t.released) / t.closed) / 10}%` : '—'}</td><td />
              </tr>
            </tbody>
          </table>
        </div>
        <p className="muted small pad">Release rate = released ÷ closed cases. Open cases are not counted against it.</p>
      </Card>
      <Card title="Most common rescue reasons">
        <ul className="list">
          {data.reasons.map(([reason, n]) => (
            <li key={reason}>{reason}<span className="right muted">{n}</span></li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
