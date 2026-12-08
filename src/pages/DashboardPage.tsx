import { useCallback, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Bot, ChevronRight, History, Settings, Swords, Users } from 'lucide-react';
import { OnlineGameRow } from '@/components/board/OnlineGameRow';
import { Avatar } from '@/components/ui/Avatar';
import { Badge, Card } from '@/components/ui/Card';
import { CopyButton } from '@/components/ui/CopyButton';
import { EmptyState } from '@/components/ui/EmptyState';
import { ButtonLink } from '@/components/ui/Button';
import { useAuth } from '@/features/auth/auth-context';
import { useInvitations } from '@/features/online/invitations-context';
import { useAsync } from '@/hooks/useAsync';
import { fmt, useT } from '@/i18n';
import { fetchMyGames, fetchMyStats } from '@/services/games';

function Stat({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div className="rounded-2xl bg-surface-2/60 px-4 py-3">
      <p className="font-display text-3xl text-ink tabular">{value ?? '–'}</p>
      <p className="mt-0.5 text-sm text-muted">{label}</p>
    </div>
  );
}

function QuickAction({ to, icon, title, body }: { to: string; icon: ReactNode; title: string; body: string }) {
  return (
    <Link
      to={to}
      className="group flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-soft transition-colors hover:border-faint motion-reduce:transition-none"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line text-muted">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-ink">{title}</span>
        <span className="block truncate text-sm text-muted">{body}</span>
      </span>
      <ChevronRight className="size-4 text-faint transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </Link>
  );
}

export function DashboardPage() {
  const t = useT();
  const { profile } = useAuth();
  const { connection } = useInvitations();
  const loadGames = useCallback(() => fetchMyGames({ limit: 8 }), []);
  const loadStats = useCallback(() => fetchMyStats(), []);
  const games = useAsync(loadGames);
  const stats = useAsync(loadStats);

  if (!profile) return null;
  const activeGames = (games.data ?? []).filter((game) => game.status === 'active');
  const recentGames = (games.data ?? []).filter((game) => game.status !== 'active');

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 md:py-14">
      <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4">
          <Avatar src={profile.avatarUrl} name={profile.username} size="xl" />
          <div>
            <h1 className="text-3xl text-ink sm:text-4xl">{fmt(t.dashboard.greeting, { name: profile.username })}</h1>
            <p className="mt-1 flex items-center gap-2 text-muted">
              {t.dashboard.subtitle}
              <Badge tone={connection === 'online' ? 'accent' : 'neutral'}>
                <span className={connection === 'online' ? 'size-1.5 rounded-full bg-accent' : 'size-1.5 rounded-full bg-faint'} aria-hidden="true" />
                {connection === 'online' ? t.dashboard.online : connection === 'connecting' ? t.dashboard.connecting : t.dashboard.offline}
              </Badge>
            </p>
          </div>
        </div>
        <Card className="flex items-center gap-4 px-5 py-4">
          <div>
            <p className="text-sm text-muted">{t.dashboard.yourId}</p>
            <p className="font-display text-2xl tracking-wide text-ink tabular">{profile.chessId}</p>
          </div>
          <CopyButton text={profile.chessId} />
        </Card>
      </div>
      <p className="mt-3 text-sm text-faint md:text-right">{t.dashboard.idHint}</p>

      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        <QuickAction to="/play/ai" icon={<Bot className="size-4.5" aria-hidden="true" />} title={t.modes.aiTitle} body={t.modes.aiBody} />
        <QuickAction to="/play/friends" icon={<Users className="size-4.5" aria-hidden="true" />} title={t.modes.friendTitle} body={t.modes.friendBody} />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex flex-col gap-6">
          {activeGames.length > 0 && (
            <Card className="p-2">
              <h2 className="flex items-center gap-2 px-3 pt-3 pb-1 text-lg text-ink">
                <Swords className="size-4.5 text-accent" aria-hidden="true" />
                {t.dashboard.activeGames}
              </h2>
              <ul>
                {activeGames.map((game) => (
                  <OnlineGameRow key={game.id} game={game} userId={profile.id} />
                ))}
              </ul>
            </Card>
          )}

          <Card className="p-2">
            <div className="flex items-center justify-between px-3 pt-3 pb-1">
              <h2 className="flex items-center gap-2 text-lg text-ink">
                <History className="size-4.5 text-accent" aria-hidden="true" />
                {t.dashboard.recentGames}
              </h2>
              <Link to="/history" className="text-sm font-medium text-accent-strong hover:underline">
                {t.dashboard.viewAll}
              </Link>
            </div>
            {games.error && !games.data ? (
              <EmptyState title={t.common.somethingWrong} body={t.common.networkError} />
            ) : recentGames.length > 0 ? (
              <ul>
                {recentGames.map((game) => (
                  <OnlineGameRow key={game.id} game={game} userId={profile.id} />
                ))}
              </ul>
            ) : games.loading && !games.data ? (
              <p className="px-3 py-6 text-sm text-faint">{t.common.loading}</p>
            ) : (
              <EmptyState
                icon={<Users className="size-4.5" aria-hidden="true" />}
                title={t.dashboard.noGamesTitle}
                body={t.dashboard.noGamesBody}
                action={
                  <ButtonLink to="/play/friends" variant="accent" size="sm">
                    {t.landing.ctaFriend}
                  </ButtonLink>
                }
              />
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card className="p-5">
            <h2 className="text-lg text-ink">{t.dashboard.statsTitle}</h2>
            <p className="text-sm text-faint">{t.dashboard.statsAiNote}</p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <Stat label={t.dashboard.statsGames} value={stats.data?.total} />
              <Stat label={t.dashboard.statsWins} value={stats.data?.wins} />
              <Stat label={t.dashboard.statsLosses} value={stats.data?.losses} />
              <Stat label={t.dashboard.statsDraws} value={stats.data?.draws} />
            </div>
          </Card>
          <Link
            to="/settings"
            className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-5 py-4 font-medium text-ink shadow-soft hover:bg-surface-2"
          >
            <Settings className="size-4.5 text-muted" aria-hidden="true" />
            <span className="flex-1">{t.dashboard.accountSettings}</span>
            <ChevronRight className="size-4 text-faint" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
