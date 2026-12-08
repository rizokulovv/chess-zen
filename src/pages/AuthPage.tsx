import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { Lock } from 'lucide-react';
import { useAuth } from '@/features/auth/auth-context';
import { OnlineNotConfigured } from '@/features/auth/RequireAuth';
import { useT } from '@/i18n';
import { Button, ButtonLink } from '@/components/ui/Button';
import { LogoMark } from '@/components/ui/Logo';
import { LoadingState } from '@/components/ui/Spinner';
import { safeNextPath } from '@/utils/format';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.57-5.17 3.57-8.65Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.88-3c-1.08.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.29 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.28a12 12 0 0 0 0 10.8l4.01-3.1Z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.6 4.59 1.8l3.44-3.44A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.28 6.6l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75Z" />
    </svg>
  );
}

export function AuthPage() {
  const t = useT();
  const { status, signInWithGoogle } = useAuth();
  const [params] = useSearchParams();
  const next = safeNextPath(params.get('next'));
  const [redirecting, setRedirecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === 'disabled') return <OnlineNotConfigured />;
  if (status === 'loading') return <LoadingState label={t.common.loading} className="min-h-[60dvh]" />;
  if (status === 'signed-in') return <Navigate to={next} replace />;

  const start = async () => {
    setError(null);
    setRedirecting(true);
    try {
      await signInWithGoogle(next);
      // The browser now navigates to Google; keep the button busy.
    } catch (err) {
      console.error('sign-in failed', err);
      setError(t.auth.errorGeneric);
      setRedirecting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-12rem)] max-w-md flex-col justify-center px-4 py-12 sm:px-6">
      <div className="animate-fade-up rounded-2xl border border-line bg-surface p-6 shadow-lift motion-reduce:animate-none sm:p-8">
        <LogoMark className="size-11" />
        <h1 className="mt-6 text-3xl text-ink">{t.auth.title}</h1>
        <p className="mt-2 leading-relaxed text-muted">{t.auth.subtitle}</p>

        <Button variant="secondary" size="lg" className="mt-8 w-full" onClick={start} loading={redirecting} icon={redirecting ? undefined : <GoogleIcon />}>
          {redirecting ? t.auth.redirecting : t.auth.google}
        </Button>

        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
            {error}
          </p>
        )}

        <p className="mt-6 flex gap-2.5 text-sm leading-relaxed text-muted">
          <Lock className="mt-0.5 size-4 shrink-0 text-faint" aria-hidden="true" />
          {t.auth.privacy}
        </p>
      </div>
      <ButtonLink to="/play/ai" variant="ghost" className="mx-auto mt-6">
        {t.auth.playAiInstead}
      </ButtonLink>
    </div>
  );
}
