import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Bot, Lock, Users } from 'lucide-react';
import { useAuth } from '@/features/auth/auth-context';
import { useT } from '@/i18n';

function ModeCard({
  to,
  icon,
  title,
  body,
  note,
}: {
  to: string;
  icon: ReactNode;
  title: string;
  body: string;
  note?: string;
}) {
  const t = useT();
  return (
    <Link
      to={to}
      className="group flex flex-col rounded-2xl border border-line bg-surface p-6 text-ink shadow-soft transition-colors hover:border-faint motion-reduce:transition-none"
    >
      <span className="flex size-10 items-center justify-center rounded-xl border border-line text-muted">{icon}</span>
      <h2 className="mt-6 text-2xl">{title}</h2>
      <p className="mt-2 leading-relaxed text-muted">{body}</p>
      {note && (
        <p className="mt-4 flex items-center gap-1.5 text-sm text-muted">
          <Lock className="size-4" aria-hidden="true" />
          {note}
        </p>
      )}
      <span className="mt-auto inline-flex items-center gap-1.5 pt-8 text-sm font-medium text-accent-strong">
        {t.modes.choose}
        <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
      </span>
    </Link>
  );
}

export function PlayPage() {
  const t = useT();
  const { status } = useAuth();
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 md:py-16">
      <h1 className="text-4xl text-ink sm:text-5xl">{t.modes.title}</h1>
      <p className="mt-3 max-w-xl text-lg text-muted">{t.modes.subtitle}</p>
      <div className="mt-10 grid gap-5 md:grid-cols-2">
        <ModeCard to="/play/ai" icon={<Bot className="size-4.5" aria-hidden="true" />} title={t.modes.aiTitle} body={t.modes.aiBody} />
        <ModeCard
          to="/play/friends"
          icon={<Users className="size-4.5" aria-hidden="true" />}
          title={t.modes.friendTitle}
          body={t.modes.friendBody}
          note={status === 'signed-in' ? undefined : t.modes.requiresSignIn}
        />
      </div>
    </div>
  );
}
