import { useEffect, useMemo, useRef } from 'react';
import { toMoveRows } from '@/lib/chess/game-utils';
import { useT } from '@/i18n';
import { cn } from '@/utils/cn';

/**
 * Numbered move list. When `onSelectPly` is given the moves become buttons
 * (used by the game review page); `currentPly` highlights the shown position.
 */
export function MoveList({
  sans,
  currentPly,
  onSelectPly,
  pendingSan,
  className,
}: {
  sans: readonly string[];
  currentPly?: number;
  onSelectPly?: (ply: number) => void;
  /** An optimistic move still being confirmed by the server. */
  pendingSan?: string | null;
  className?: string;
}) {
  const t = useT();
  const all = useMemo(() => (pendingSan ? [...sans, pendingSan] : [...sans]), [sans, pendingSan]);
  const rows = useMemo(() => toMoveRows(all), [all]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const activePly = currentPly ?? sans.length;
  const followLatest = currentPly === undefined || currentPly === sans.length;

  useEffect(() => {
    const el = scrollRef.current;
    if (el && followLatest) el.scrollTop = el.scrollHeight;
  }, [all.length, followLatest]);

  if (all.length === 0) {
    return <p className={cn('px-4 py-6 text-center text-sm text-faint', className)}>{t.game.noMoves}</p>;
  }

  const cell = (san: string | undefined, ply: number) => {
    if (!san) return <span />;
    const isPending = Boolean(pendingSan) && ply === all.length;
    const active = ply === activePly;
    const classes = cn(
      'rounded-lg px-2 py-1 text-left font-medium tabular transition-colors',
      active ? 'bg-accent-soft text-accent-strong' : 'text-ink',
      isPending && 'opacity-55',
      onSelectPly && !active && 'hover:bg-surface-2',
    );
    return onSelectPly ? (
      <button type="button" className={classes} onClick={() => onSelectPly(ply)} aria-current={active ? 'step' : undefined}>
        {san}
      </button>
    ) : (
      <span className={classes}>{san}</span>
    );
  };

  return (
    <div ref={scrollRef} className={cn('scrollbar-thin overflow-y-auto', className)}>
      <ol className="grid grid-cols-[2.25rem_1fr_1fr] gap-x-1 gap-y-0.5 p-2 text-sm" aria-label={t.game.moves}>
        {rows.map((row) => (
          <li key={row.number} className="contents">
            <span className="py-1 pl-1 text-faint tabular">{row.number}.</span>
            {cell(row.white, row.whitePly)}
            {cell(row.black, row.blackPly)}
          </li>
        ))}
      </ol>
    </div>
  );
}
