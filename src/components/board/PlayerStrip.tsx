import type { PieceSymbol } from 'chess.js';
import { usePreferences } from '@/features/settings/preferences-context';
import { PIECE_SETS } from '@/lib/chess/pieces';
import { fmt, useT } from '@/i18n';
import { Avatar } from '@/components/ui/Avatar';
import type { Color } from '@/types/domain';
import { cn } from '@/utils/cn';

/** Small row of pieces this player has captured, plus a material lead. */
export function CapturedPieces({ pieces, capturedColor, advantage }: { pieces: PieceSymbol[]; capturedColor: Color; advantage: number }) {
  const t = useT();
  const { prefs } = usePreferences();
  const set = PIECE_SETS[prefs.pieceSet];
  if (pieces.length === 0 && advantage <= 0) return <span className="h-5" />;
  const names = pieces.map((p) => t.game.pieces[p]).join(', ');
  return (
    <span className="flex h-5 items-center" title={names}>
      <span className="sr-only">
        {t.game.captured}: {names}
      </span>
      <span className="flex -space-x-1.5" aria-hidden="true">
        {pieces.map((piece, index) => (
          <span key={`${piece}-${index}`} className="block size-5 opacity-85">
            {set[`${capturedColor}${piece.toUpperCase()}`]?.()}
          </span>
        ))}
      </span>
      {advantage > 0 && (
        <span className="ml-1.5 text-xs font-medium text-muted tabular">{fmt(t.game.materialAdvantage, { n: advantage })}</span>
      )}
    </span>
  );
}

export function PlayerStrip({
  name,
  avatarUrl,
  color,
  active,
  captured,
  advantage,
  status,
  online,
  isYou = false,
}: {
  name: string;
  avatarUrl?: string | null;
  color: Color;
  /** True when it is this player's turn. */
  active: boolean;
  captured: PieceSymbol[];
  advantage: number;
  /** Optional status text (e.g. "thinking…"). */
  status?: string | null;
  /** Presence indicator; undefined hides it. */
  online?: boolean;
  isYou?: boolean;
}) {
  const t = useT();
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition-colors motion-reduce:transition-none',
        active ? 'border-accent/45 bg-accent-soft/60' : 'border-transparent bg-transparent',
      )}
    >
      <span className="relative">
        <Avatar src={avatarUrl} name={name} size="md" />
        {online !== undefined && (
          <span
            className={cn('absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-surface', online ? 'bg-accent' : 'bg-faint')}
            aria-hidden="true"
          />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 truncate text-sm font-medium text-ink">
          <span className="truncate">{name}</span>
          {isYou && <span className="rounded-md bg-surface-2 px-1.5 text-xs font-medium text-muted">{t.common.you}</span>}
          <span
            className={cn('inline-block size-2.5 shrink-0 rounded-full ring-1 ring-line', color === 'w' ? 'bg-[#fff8f9]' : 'bg-[#2b010b]')}
            aria-label={color === 'w' ? t.game.white : t.game.black}
            role="img"
          />
          {online !== undefined && <span className="sr-only">{online ? t.online.opponentOnline : t.online.opponentOffline}</span>}
        </p>
        <div className="flex items-center gap-2 text-xs text-muted">
          <CapturedPieces pieces={captured} capturedColor={color === 'w' ? 'b' : 'w'} advantage={advantage} />
          {status && (
            <span className="flex items-center gap-1.5 truncate" aria-live="polite">
              <span className="size-1.5 animate-pulse rounded-full bg-accent motion-reduce:animate-none" aria-hidden="true" />
              {status}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
