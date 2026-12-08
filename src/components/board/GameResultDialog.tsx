import type { ReactNode } from 'react';
import { Handshake, Sprout, Trophy } from 'lucide-react';
import { resultFor } from '@/lib/chess/game-utils';
import { useT } from '@/i18n';
import { Modal } from '@/components/ui/Modal';
import type { Color, GameResult, Termination } from '@/types/domain';
import { cn } from '@/utils/cn';

/**
 * End-of-game summary. `perspective` is the local player's colour (null = spectator view).
 *
 * Actions: `primaryAction` is shown full-width on top and receives focus when the dialog
 * opens (give it `data-autofocus`); `secondaryActions` sit underneath in a grid that
 * stacks on narrow screens, so long labels never overflow the dialog.
 */
export function GameResultDialog({
  open,
  onClose,
  result,
  termination,
  perspective,
  primaryAction,
  secondaryActions,
}: {
  open: boolean;
  onClose: () => void;
  result: GameResult;
  termination: Termination;
  perspective: Color | null;
  primaryAction: ReactNode;
  secondaryActions?: ReactNode;
}) {
  const t = useT();
  const outcome = perspective ? resultFor(result, perspective) : null;
  const isDraw = result === '1/2-1/2';
  const title =
    outcome === 'win'
      ? t.game.resultWin
      : outcome === 'loss'
        ? t.game.resultLoss
        : isDraw
          ? t.game.resultDraw
          : result === '1-0'
            ? t.game.whiteWins
            : t.game.blackWins;

  const tone = outcome === 'win' ? 'win' : isDraw ? 'draw' : outcome === 'loss' ? 'loss' : 'neutral';
  const Icon = isDraw ? Handshake : tone === 'loss' ? Sprout : Trophy;
  const chip = {
    win: 'bg-accent-soft text-accent-strong',
    draw: 'bg-warn-soft text-warn',
    loss: 'bg-surface-2 text-muted',
    neutral: 'bg-surface-2 text-ink',
  }[tone];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="md"
      description={
        <span className="flex items-center gap-2">
          <span className="font-medium text-ink tabular">{result.replaceAll('1/2', '½')}</span>
          <span aria-hidden="true">·</span>
          <span className="sr-only">,</span>{' '}
          <span>{t.game.reasons[termination]}</span>
        </span>
      }
      media={
        <div className={cn('mb-4 flex size-12 items-center justify-center rounded-2xl', chip)}>
          <Icon className="size-6" aria-hidden="true" />
        </div>
      }
      footer={
        <div className="flex w-full flex-col gap-2.5">
          <div className="grid">{primaryAction}</div>
          {secondaryActions && <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">{secondaryActions}</div>}
        </div>
      }
    />
  );
}
