import { useEffect, type ReactNode } from 'react';

export function StatusBadge({ status }: { status: string }) {
  const tone =
    status === 'Needs Review' ? 'warn'
    : status === 'In Treatment' ? 'info'
    : status === 'Released' ? 'good'
    : status === 'Stable' ? 'neutral'
    : 'muted';
  return <span className={`badge badge-${tone}`}>{status}</span>;
}

export function RoleBadge({ role }: { role: string }) {
  return <span className={`badge role-${role.toLowerCase()}`}>{role}</span>;
}

export function ErrorNote({ message }: { message: string }) {
  if (!message) return null;
  return <div className="error-note" role="alert">{message}</div>;
}

export function Loading() {
  return <div className="muted pad">Loading…</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Card({ title, actions, children, className = '' }: {
  title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-header">
          {title && <h2>{title}</h2>}
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <header className="modal-header">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </header>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, hint, error, children, wide }: {
  label: string; hint?: string; error?: string; children: ReactNode; wide?: boolean;
}) {
  return (
    <label className={`field ${wide ? 'field-wide' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

export function OccupancyBar({ occupied, capacity }: { occupied: number; capacity: number }) {
  const pct = Math.min(100, Math.round((occupied / capacity) * 100));
  const tone = occupied >= capacity ? 'full' : pct >= 75 ? 'high' : 'ok';
  return (
    <div className="occ-bar" aria-label={`${occupied} of ${capacity} spaces used`}>
      <div className={`occ-fill occ-${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
}
