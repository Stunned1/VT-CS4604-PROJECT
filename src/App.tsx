import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import Layout from './components/Layout';
import ThemeToggle from './components/ThemeToggle';
import Login from './pages/Login';
import Home from './pages/Home';
import Animals from './pages/Animals';
import AnimalDetail from './pages/AnimalDetail';
import NewIntake from './pages/NewIntake';
import Enclosures from './pages/Enclosures';
import EnclosureDetail from './pages/EnclosureDetail';
import Staff from './pages/Staff';
import Profile from './pages/Profile';
import Reports from './pages/Reports';

function Gate() {
  const { session, staff, loading, signOut } = useAuth();
  if (!session) return <Login />;
  if (loading) return <div className="muted pad">Loading…</div>;
  if (!staff) {
    return (
      <div className="login-page">
        <ThemeToggle className="login-theme" />
        <div className="login-card">
          <h1>Not a staff account</h1>
          <p>
            You are signed in as <strong>{session.user.email}</strong>, but that email is not on the staff list
            (or has not been confirmed yet). Ask an admin to add you, then sign in again.
          </p>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </div>
    );
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="animals" element={<Animals />} />
        <Route path="animals/:id" element={<AnimalDetail />} />
        <Route path="intake/new" element={<NewIntake />} />
        <Route path="enclosures" element={<Enclosures />} />
        <Route path="enclosures/:id" element={<EnclosureDetail />} />
        <Route path="staff" element={<Staff />} />
        <Route path="staff/:id" element={<Profile />} />
        <Route path="profile" element={<Profile />} />
        <Route path="reports" element={<Reports />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Gate />
      </BrowserRouter>
    </AuthProvider>
  );
}
