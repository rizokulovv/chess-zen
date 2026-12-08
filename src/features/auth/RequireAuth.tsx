import { Navigate, Outlet, useLocation } from 'react-router';
import { CloudOff, UserRoundX } from 'lucide-react';
import { useT } from '@/i18n';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingState } from '@/components/ui/Spinner';
import { useAuth } from './auth-context';

/** Message shown in place of online features when Supabase isn't configured. */
export function OnlineNotConfigured() {
  const t = useT();
  return (
    <div className="mx-auto max-w-xl px-5 py-16">
      <EmptyState
        icon={<CloudOff className="size-4.5" aria-hidden="true" />}
        title={t.auth.notConfiguredTitle}
        body={t.auth.notConfiguredBody}
        action={
          <ButtonLink to="/play/ai" variant="accent">
            {t.landing.ctaAi}
          </ButtonLink>
        }
      />
    </div>
  );
}

/**
 * Route guard: renders child routes only for signed-in users with a loaded
 * profile; otherwise redirects to /auth and returns here after sign-in.
 */
export function RequireAuth() {
  const t = useT();
  const { status, profileStatus, reloadProfile } = useAuth();
  const location = useLocation();

  if (status === 'disabled') return <OnlineNotConfigured />;
  if (status === 'loading') return <LoadingState label={t.common.loading} />;
  if (status === 'signed-out') {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/auth?next=${next}`} replace />;
  }
  if (profileStatus === 'error') {
    return (
      <div className="mx-auto max-w-xl px-5 py-16">
        <EmptyState
          icon={<UserRoundX className="size-4.5" aria-hidden="true" />}
          title={t.auth.profileError}
          body={t.common.networkError}
          action={<Button onClick={reloadProfile}>{t.common.retry}</Button>}
        />
      </div>
    );
  }
  if (profileStatus !== 'ready') return <LoadingState label={t.common.loading} />;
  return <Outlet />;
}
