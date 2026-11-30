import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { initials } from '../lib/format';
import ThemeToggle from './ThemeToggle';

export default function Layout() {
  const { staff, can, signOut } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');

  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand">WildTrack</Link>
        <nav className="nav">
          <NavLink to="/" end>Home</NavLink>
          <NavLink to="/animals">Animals</NavLink>
          <NavLink to="/enclosures">Enclosures</NavLink>
          <NavLink to="/staff">Staff</NavLink>
          <NavLink to="/reports">Reports</NavLink>
        </nav>
        <form
          className="search"
          onSubmit={(e) => {
            e.preventDefault();
            navigate(`/animals?q=${encodeURIComponent(search.trim())}`);
          }}
        >
          <input
            type="search"
            placeholder="Search animals, species, #ID…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search animals"
          />
        </form>
        <ThemeToggle />
        {can('Admin', 'Veterinarian', 'Rehabilitator') && (
          <Link to="/intake/new" className="btn btn-primary">+ New Intake</Link>
        )}
        {staff && (
          <div className="user-chip">
            <Link to="/profile" className="user-link" title="My profile & settings">
              <span className="avatar">{initials(staff.first_name, staff.last_name)}</span>
              <span className="user-meta">
                <strong>{staff.first_name}</strong>
                <small>{staff.role}</small>
              </span>
            </Link>
            <button className="btn btn-ghost btn-sm" onClick={signOut}>Sign out</button>
          </div>
        )}
      </header>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
