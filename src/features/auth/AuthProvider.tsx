import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase/client';
import { fmt, useT } from '@/i18n';
import { useToast } from '@/components/ui/toast-context';
import { loadOwnProfile, updateUsername as saveUsername } from '@/services/profile';
import type { Profile } from '@/types/domain';
import { safeNextPath } from '@/utils/format';
import { AuthContext, type AuthContextValue, type AuthStatus, type ProfileStatus } from './auth-context';

interface ProfileState {
  userId: string;
  profile: Profile | null;
  error: boolean;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const toast = useToast();
  /** undefined = still restoring the persisted session. */
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null);
  const [profileState, setProfileState] = useState<ProfileState | null>(null);
  const [profileNonce, setProfileNonce] = useState(0);
  const manualSignOut = useRef(false);
  const hadSession = useRef(false);

  // Restore the session and follow auth events (sign-in, token refresh, expiry).
  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active) setSession(data.session);
      })
      .catch(() => {
        if (active) setSession(null);
      });

    // Keep this callback synchronous: awaiting other Supabase calls inside
    // onAuthStateChange can deadlock the auth client.
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (!active) return;
      if (event === 'SIGNED_OUT' && hadSession.current && !manualSignOut.current) {
        toast.show({ id: 'session-expired', tone: 'warn', title: t.auth.sessionExpired });
      }
      if (event === 'SIGNED_OUT') manualSignOut.current = false;
      setSession(next);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [toast, t]);

  useEffect(() => {
    hadSession.current = Boolean(session);
  }, [session]);

  const userId = session?.user.id ?? null;

  // Load (or lazily create) the profile whenever the signed-in user changes.
  useEffect(() => {
    if (!userId) return;
    let active = true;
    loadOwnProfile(userId)
      .then((profile) => {
        if (active) setProfileState({ userId, profile, error: false });
      })
      .catch((error: unknown) => {
        console.error('profile load failed', error);
        if (active) setProfileState({ userId, profile: null, error: true });
      });
    return () => {
      active = false;
    };
  }, [userId, profileNonce]);

  const status: AuthStatus = !supabase ? 'disabled' : session === undefined ? 'loading' : session ? 'signed-in' : 'signed-out';

  const current = profileState && profileState.userId === userId ? profileState : null;
  const profile = current?.profile ?? null;
  const profileStatus: ProfileStatus = !userId ? 'idle' : !current ? 'loading' : current.error ? 'error' : 'ready';

  const signInWithGoogle = useCallback(async (next?: string) => {
    if (!supabase) throw new Error('not_configured');
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNextPath(next))}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, queryParams: { prompt: 'select_account' } },
    });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    manualSignOut.current = true;
    // "local" ends this browser's session only; other devices stay signed in.
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) {
      manualSignOut.current = false;
      throw error;
    }
    setProfileState(null);
    toast.info(t.auth.signedOut);
  }, [toast, t]);

  const updateUsername = useCallback(
    async (username: string) => {
      if (!userId) throw new Error('not_signed_in');
      const updated = await saveUsername(userId, username);
      setProfileState({ userId, profile: updated, error: false });
    },
    [userId],
  );

  const reloadProfile = useCallback(() => {
    setProfileState(null);
    setProfileNonce((n) => n + 1);
  }, []);

  // Greet once per sign-in, after the profile is known.
  const greetedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!profile || greetedFor.current === profile.id) return;
    const freshLogin = window.location.pathname.startsWith('/auth/callback');
    greetedFor.current = profile.id;
    if (freshLogin) toast.success(fmt(t.auth.signedIn, { name: profile.username }));
  }, [profile, toast, t]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session: session ?? null,
      user: session?.user ?? null,
      profile,
      profileStatus,
      signInWithGoogle,
      signOut,
      updateUsername,
      reloadProfile,
    }),
    [status, session, profile, profileStatus, signInWithGoogle, signOut, updateUsername, reloadProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
