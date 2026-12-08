import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { Bot, ChevronRight, Users } from 'lucide-react';
import { OnlineGameRow } from '@/components/board/OnlineGameRow';
import { ButtonLink } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Segmented } from '@/components/ui/Segmented';
import { loadAiHistory } from '@/features/ai/ai-storage';
import { useAuth } from '@/features/auth/auth-context';
import { useAsync } from '@/hooks/useAsync';
import { resultFor } from '@/lib/chess/game-utils';
import { fmt, useT } from '@/i18n';
import { fetchMyGames } from '@/services/games';
import type { AiGameRecord } from '@/types/domain';
import { formatDateTime } from '@/utils/format';

function OnlineHistory({ userId }: { userId: string }) {
  const t = useT();
  const load = useCallback(() => fetchMyGames({ status: 'finished', limit: 50 }), []);
  const games = useAsync(load);
  if (games.loading && !games.data) return <p className="px-4 py-8 text-sm text-faint">{t.common.loading}</p>;
  if (games.error && !games.data) return <EmptyState title={t.common.somethingWrong} body={t.common.networkError} />;
  if (!games.data || games.data.length === 0) {
    return <EmptyState icon={<Users className="size-4.5" aria-hidden="true" />} title={t.history.emptyOnline} />;
  }
  return (
    <ul>
      {games.data.map((game) => (
        <OnlineGameRow key={game.id} game={game} userId={userId} />
      ))}
    </ul>
  );
}

function AiRow({ record }: { record: AiGameRecord }) {
  const t = useT();
  const outcome = resultFor(record.result, record.playerColor);
  return (
    <li>
      <Link to={`/history/ai/${record.id}`} className="flex items-center gap-3 rounded-2xl px-3 py-3 transition-colors hover:bg-surface-2">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted">
          <Bot className="size-4.5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-ink">{fmt(t.history.vsComputer, { level: t.ai.levels[record.level].name })}</p>
          <p className="truncate text-sm text-muted">
            {record.playerColor === 'w' ? t.game.white : t.game.black} · {t.game.reasons[record.termination]} ·{' '}
            {fmt(t.history.movesCount, { n: Math.ceil(record.moveCount / 2) })} · {formatDateTime(record.finishedAt)}
          </p>
        </div>
        <Badge tone={outcome === 'win' ? 'accent' : outcome === 'loss' ? 'danger' : 'neutral'}>
          {outcome === 'win' ? t.dashboard.statsWins : outcome === 'loss' ? t.dashboard.statsLosses : t.dashboard.statsDraws}
        </Badge>
        <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
      </Link>
    </li>
  );
}

export function HistoryPage() {
  const t = useT();
  const { status, profile } = useAuth();
  const [tab, setTab] = useState<'online' | 'ai'>(status === 'signed-in' ? 'online' : 'ai');
  const [aiGames] = useState(loadAiHistory);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 md:py-14">
      <h1 className="text-4xl text-ink sm:text-5xl">{t.history.title}</h1>
      <p className="mt-3 text-lg text-muted">{t.history.subtitle}</p>

      <Segmented
        className="mt-8 max-w-sm"
        label={t.history.title}
        hideLabel
        value={tab}
        onChange={setTab}
        options={[
          { value: 'online', label: t.history.tabOnline },
          { value: 'ai', label: t.history.tabAi },
        ]}
      />

      <Card className="mt-5 p-2">
        {tab === 'ai' ? (
          aiGames.length > 0 ? (
            <ul>
              {aiGames.map((record) => (
                <AiRow key={record.id} record={record} />
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={<Bot className="size-4.5" aria-hidden="true" />}
              title={t.history.emptyAi}
              action={
                <ButtonLink to="/play/ai" size="sm" variant="accent">
                  {t.landing.ctaAi}
                </ButtonLink>
              }
            />
          )
        ) : status === 'signed-in' && profile ? (
          <OnlineHistory userId={profile.id} />
        ) : status === 'disabled' ? (
          <EmptyState title={t.auth.notConfiguredTitle} body={t.auth.notConfiguredBody} />
        ) : (
          <EmptyState
            icon={<Users className="size-4.5" aria-hidden="true" />}
            title={t.history.signInForOnline}
            action={
              <ButtonLink to="/auth?next=%2Fhistory" size="sm">
                {t.nav.signIn}
              </ButtonLink>
            }
          />
        )}
      </Card>
    </div>
  );
}
