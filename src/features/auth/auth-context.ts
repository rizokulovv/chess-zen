import { createContext, useContext } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { Profile } from '@/types/domain';

/**
 * disabled   — Supabase env vars missing; online features are unavailable.
 * loading    — restoring the persisted session.
 * signed-out — no session.
 * signed-in  — valid session (the profile may still be loading).
 */
export type AuthStatus = 'disabled' | 'loading' | 'signed-out' | 'signed-in';
export type ProfileStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface AuthContextValue {
  status: AuthStatus;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  profileStatus: ProfileStatus;
  signInWithGoogle: (next?: string) => Promise<void>;
  signOut: () => Promise<void>;
  updateUsername: (username: string) => Promise<void>;
  reloadProfile: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
