import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Role, StaffMember } from './types';

interface AuthState {
  session: Session | null;
  staff: StaffMember | null;
  loading: boolean;
  /** UI convenience only; the database enforces the same rules with RLS. */
  can: (...roles: Role[]) => boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [staff, setStaff] = useState<StaffMember | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) {
      setStaff(null);
      return;
    }
    setLoading(true);
    supabase
      .rpc('current_staff')
      .then(({ data }) => {
        const rows = (data ?? []) as StaffMember[];
        setStaff(rows[0] ?? null);
        setLoading(false);
      });
  }, [userId]);

  const value: AuthState = {
    session,
    staff,
    loading,
    can: (...roles) => !!staff && roles.includes(staff.role),
    signOut: async () => {
      await supabase.auth.signOut();
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
