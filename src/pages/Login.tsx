import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { ErrorNote, Field } from '../components/ui';
import ThemeToggle from '../components/ThemeToggle';

export default function Login() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setInfo('');
    const creds = { email: email.trim(), password };
    const { data, error } =
      mode === 'signin'
        ? await supabase.auth.signInWithPassword(creds)
        : await supabase.auth.signUp(creds);
    setBusy(false);
    if (error) return setError(error.message);
    if (mode === 'signup' && !data.session) {
      setInfo('Check your inbox to confirm your email, then sign in.');
    }
  }

  return (
    <div className="login-page">
      <ThemeToggle className="login-theme" />
      <form className="login-card" onSubmit={submit}>
        <h1>WildTrack</h1>
        <p className="muted">Wildlife rehabilitation records. Staff sign-in only.</p>
        <Field label="Email">
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" hint={mode === 'signup' ? 'At least 6 characters.' : undefined}>
          <input
            type="password"
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <ErrorNote message={error} />
        {info && <div className="info-note">{info}</div>}
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
        </button>
        <p className="muted small center">
          {mode === 'signin' ? 'First time here? ' : 'Already have an account? '}
          <button type="button" className="link-btn" onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}>
            {mode === 'signin' ? 'Create an account' : 'Sign in'}
          </button>
        </p>
        <p className="muted small center">
          Accounts only see data once an admin has added your email as a staff member.
        </p>
      </form>
    </div>
  );
}
