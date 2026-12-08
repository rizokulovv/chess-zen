// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n/I18nProvider';
import { messages } from '@/i18n';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { AuthContext, useAuth, type AuthContextValue } from '@/features/auth/auth-context';
import type * as SupabaseClientModule from '@/lib/supabase/client';

type AuthCallback = (event: string, session: unknown) => void;

const fake = vi.hoisted(() => {
  const state = {
    authCallback: null as ((event: string, session: unknown) => void) | null,
    session: null as unknown,
    profileRow: null as unknown,
    ensuredRow: null as unknown,
  };
  const maybeSingle = vi.fn(async () => ({ data: state.profileRow, error: null }));
  const rpcSingle = vi.fn(async () => ({ data: state.ensuredRow, error: null }));
  const client = {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: state.session }, error: null })),
      onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => void) => {
        state.authCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
      signOut: vi.fn(async () => ({ error: null })),
      signInWithOAuth: vi.fn(async () => ({ data: {}, error: null })),
    },
    from: vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle }) }) })),
    rpc: vi.fn(() => ({ single: rpcSingle })),
  };
  return { state, client };
});

vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: true,
  supabase: fake.client,
  requireSupabase: () => fake.client,
}));

const { AuthProvider } = await import('@/features/auth/AuthProvider');
const { RequireAuth } = await import('@/features/auth/RequireAuth');

const session = { access_token: 'token', user: { id: 'user-1' } };
const profileRow = { id: 'user-1', chess_id: 'CH-739281', username: 'Dilnoza', avatar_url: null, created_at: '2026-12-01T00:00:00Z' };

function Probe() {
  const auth = useAuth();
  return (
    <div>
      <p data-testid="status">{auth.status}</p>
      <p data-testid="profile">{`${auth.profileStatus}:${auth.profile?.chessId ?? '-'}`}</p>
      <button type="button" onClick={() => void auth.signOut()}>
        sign-out
      </button>
      <button type="button" onClick={() => void auth.signInWithGoogle('/play/friends')}>
        sign-in
      </button>
    </div>
  );
}

function renderProvider() {
  return render(
    <I18nProvider>
      <ToastProvider>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </ToastProvider>
    </I18nProvider>,
  );
}

describe('AuthProvider', () => {
  beforeEach(() => {
    fake.state.session = null;
    fake.state.profileRow = null;
    fake.state.ensuredRow = null;
    fake.state.authCallback = null;
    vi.clearAllMocks();
  });

  it('restores a persisted session and loads the profile', async () => {
    fake.state.session = session;
    fake.state.profileRow = profileRow;
    renderProvider();
    expect(screen.getByTestId('status')).toHaveTextContent('loading');
    await waitFor(() => expect(screen.getByTestId('profile')).toHaveTextContent('ready:CH-739281'));
    expect(screen.getByTestId('status')).toHaveTextContent('signed-in');
    expect(fake.client.from).toHaveBeenCalledWith('profiles');
    expect(fake.client.rpc).not.toHaveBeenCalled();
  });

  it('creates the profile through ensure_profile when none exists yet', async () => {
    fake.state.session = session;
    fake.state.ensuredRow = profileRow;
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('profile')).toHaveTextContent('ready:CH-739281'));
    expect(fake.client.rpc).toHaveBeenCalledWith('ensure_profile');
  });

  it('reports signed-out when there is no session', async () => {
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'));
    expect(screen.getByTestId('profile')).toHaveTextContent('idle:-');
  });

  it('signs out of this browser only and does not warn about expiry', async () => {
    fake.state.session = session;
    fake.state.profileRow = profileRow;
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('profile')).toHaveTextContent('ready'));

    await userEvent.click(screen.getByRole('button', { name: 'sign-out' }));
    expect(fake.client.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    act(() => (fake.state.authCallback as AuthCallback)('SIGNED_OUT', null));

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'));
    expect(screen.getByText(messages.auth.signedOut)).toBeInTheDocument();
    expect(screen.queryByText(messages.auth.sessionExpired)).not.toBeInTheDocument();
  });

  it('tells the user when the session expires on its own', async () => {
    fake.state.session = session;
    fake.state.profileRow = profileRow;
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-in'));

    act(() => (fake.state.authCallback as AuthCallback)('SIGNED_OUT', null));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'));
    expect(screen.getByText(messages.auth.sessionExpired)).toBeInTheDocument();
  });

  it('starts Google OAuth with a same-origin callback that keeps the return path', async () => {
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'));
    await userEvent.click(screen.getByRole('button', { name: 'sign-in' }));
    expect(fake.client.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=%2Fplay%2Ffriends`,
        queryParams: { prompt: 'select_account' },
      },
    });
  });
});

function authValue(patch: Partial<AuthContextValue>): AuthContextValue {
  return {
    status: 'signed-in',
    session: null,
    user: null,
    profile: null,
    profileStatus: 'ready',
    signInWithGoogle: vi.fn(),
    signOut: vi.fn(),
    updateUsername: vi.fn(),
    reloadProfile: vi.fn(),
    ...patch,
  };
}

function LocationProbe() {
  const location = useLocation();
  return <p data-testid="location">{`${location.pathname}${location.search}`}</p>;
}

function renderGuard(value: AuthContextValue) {
  return render(
    <I18nProvider>
      <AuthContext.Provider value={value}>
        <MemoryRouter initialEntries={['/play/friends?tab=in']}>
          <Routes>
            <Route element={<RequireAuth />}>
              <Route path="/play/friends" element={<p>protected content</p>} />
            </Route>
            <Route path="/auth" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </I18nProvider>,
  );
}

describe('RequireAuth (protected routes)', () => {
  it('redirects signed-out visitors to /auth and remembers where they were going', () => {
    renderGuard(authValue({ status: 'signed-out', profileStatus: 'idle' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/auth?next=%2Fplay%2Ffriends%3Ftab%3Din');
    expect(screen.queryByText('protected content')).not.toBeInTheDocument();
  });

  it('renders the page once the profile is ready', () => {
    renderGuard(authValue({}));
    expect(screen.getByText('protected content')).toBeInTheDocument();
  });

  it('waits while the session or profile is loading', () => {
    renderGuard(authValue({ status: 'signed-in', profileStatus: 'loading' }));
    expect(screen.getByText(messages.common.loading)).toBeInTheDocument();
    expect(screen.queryByText('protected content')).not.toBeInTheDocument();
  });

  it('explains that online play is unavailable when Supabase is not configured', () => {
    renderGuard(authValue({ status: 'disabled', profileStatus: 'idle' }));
    expect(screen.getByText(messages.auth.notConfiguredTitle)).toBeInTheDocument();
  });

  it('offers a retry when the profile fails to load', async () => {
    const reloadProfile = vi.fn();
    renderGuard(authValue({ profileStatus: 'error', reloadProfile }));
    await userEvent.click(screen.getByRole('button', { name: messages.common.retry }));
    expect(reloadProfile).toHaveBeenCalledOnce();
  });
});

describe('Supabase browser client configuration', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.doUnmock('@supabase/supabase-js');
    vi.resetModules();
  });

  async function loadRealClient() {
    vi.resetModules();
    const createClient = vi.fn(() => ({ marker: 'client' }));
    vi.doMock('@supabase/supabase-js', () => ({ createClient }));
    const mod = await vi.importActual<typeof SupabaseClientModule>('@/lib/supabase/client');
    return { mod, createClient };
  }

  it('uses only the publishable key with persisted PKCE sessions', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example-ref.supabase.co');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    const { mod, createClient } = await loadRealClient();
    expect(mod.isSupabaseConfigured).toBe(true);
    expect(createClient).toHaveBeenCalledWith(
      'https://example-ref.supabase.co',
      'sb_publishable_test',
      expect.objectContaining({
        auth: expect.objectContaining({ flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }),
      }),
    );
  });

  it('disables online features instead of crashing when env vars are missing', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '');
    const { mod, createClient } = await loadRealClient();
    expect(mod.isSupabaseConfigured).toBe(false);
    expect(mod.supabase).toBeNull();
    expect(createClient).not.toHaveBeenCalled();
    expect(() => mod.requireSupabase()).toThrow(mod.SupabaseNotConfiguredError);
  });
});
