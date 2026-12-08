import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { resultFor } from '@/lib/chess/game-utils';
import { fmt, useT } from '@/i18n';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Card';
import { colorOf } from '@/services/mappers';
import type { OnlineGame } from '@/types/domain';
import { formatDateTime } from '@/utils/format';

/** One online game in a list: opponent, colour, result and a link to play or review it. */
export function OnlineGameRow({ game, userId }: { game: OnlineGame; userId: string }) {
  const t = useT();
  const color = colorOf(game, userId) ?? 'w';
  const opponent = color === 'w' ? game.black : game.white;
  const name = opponent?.username ?? t.common.player;
  const active = game.status === 'active';
  const outcome = game.result ? resultFor(game.result, color) : null;
  const href = active ? `/play/online/${game.id}` : `/history/online/${game.id}`;

  return (
    <li>
      <Link to={href} className="flex items-center gap-3 rounded-2xl px-3 py-3 transition-colors hover:bg-surface-2 motion-reduce:transition-none">
        <Avatar src={opponent?.avatarUrl} name={name} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-ink">{name}</p>
          <p className="truncate text-sm text-muted">
            {color === 'w' ? t.game.white : t.game.black} · {fmt(t.history.movesCount, { n: Math.ceil(game.plyCount / 2) })} ·{' '}
            {formatDateTime(game.updatedAt)}
          </p>
        </div>
        {active ? (
          <Badge tone="accent">{game.currentTurn === color ? t.game.yourTurn : t.history.inProgress}</Badge>
        ) : outcome ? (
          <Badge tone={outcome === 'win' ? 'accent' : outcome === 'loss' ? 'danger' : 'neutral'}>
            {outcome === 'win' ? t.dashboard.statsWins : outcome === 'loss' ? t.dashboard.statsLosses : t.dashboard.statsDraws}
          </Badge>
        ) : null}
        <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
      </Link>
    </li>
  );
}
