import { Navigate, useSearchParams } from 'react-router';
import { CircleAlert } from 'lucide-react';
import { useAuth } from '@/features/auth/auth-context';
import { useT } from '@/i18n';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingState } from '@/components/ui/Spinner';
import { safeNextPath } from '@/utils/format';

/**
 * OAuth return URL. supabase-js (detectSessionInUrl + PKCE) exchanges the
 * `code` parameter automatically; this page waits for the result.
 */
export function AuthCallbackPage() {
  const t = useT();
  const { status } = useAuth();
  const [params] = useSearchParams();
  const next = safeNextPath(params.get('next'));
  const providerError = params.get('error_description') ?? params.get('error');

  if (status === 'signed-in') return <Navigate to={next} replace />;

  if (providerError || status === 'signed-out' || status === 'disabled') {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <EmptyState
          icon={<CircleAlert className="size-4.5" aria-hidden="true" />}
          title={t.auth.errorTitle}
          body={providerError ? `${t.auth.errorGeneric} (${providerError})` : t.auth.errorGeneric}
          action={
            <ButtonLink to={`/auth?next=${encodeURIComponent(next)}`} variant="primary">
              {t.common.retry}
            </ButtonLink>
          }
        />
      </div>
    );
  }

  return <LoadingState label={t.auth.finishing} className="min-h-[60dvh]" />;
}
