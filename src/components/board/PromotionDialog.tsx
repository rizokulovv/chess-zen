import { usePreferences } from '@/features/settings/preferences-context';
import { PIECE_SETS } from '@/lib/chess/pieces';
import { useT } from '@/i18n';
import { Modal } from '@/components/ui/Modal';
import type { Color, PromotionPiece } from '@/types/domain';

const CHOICES: PromotionPiece[] = ['q', 'r', 'b', 'n'];

export function PromotionDialog({
  open,
  color,
  onSelect,
  onCancel,
}: {
  open: boolean;
  color: Color;
  onSelect: (piece: PromotionPiece) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const { prefs } = usePreferences();
  const pieces = PIECE_SETS[prefs.pieceSet];
  return (
    <Modal open={open} onClose={onCancel} title={t.game.promotionTitle}>
      <div className="grid grid-cols-4 gap-2.5">
        {CHOICES.map((piece) => {
          const render = pieces[`${color}${piece.toUpperCase()}`];
          return (
            <button
              key={piece}
              type="button"
              onClick={() => onSelect(piece)}
              className="group flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-surface-2/60 p-2.5 transition-colors hover:border-accent hover:bg-accent-soft"
            >
              <span className="block size-14" aria-hidden="true">
                {render?.()}
              </span>
              <span className="text-xs font-medium text-muted group-hover:text-ink">{t.game.pieces[piece]}</span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
