import { useCallback, useId, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Chessboard, type Arrow, type PieceDropHandlerArgs, type PieceHandlerArgs, type SquareHandlerArgs } from 'react-chessboard';
import { usePreferences } from '@/features/settings/preferences-context';
import { BOARD_THEMES, buildSquareStyles } from '@/lib/chess/board-themes';
import { isPromotionMove, legalTargets } from '@/lib/chess/game-utils';
import { PIECE_SETS } from '@/lib/chess/pieces';
import { useT } from '@/i18n';
import type { Color, PromotionPiece } from '@/types/domain';
import { cn } from '@/utils/cn';
import { PromotionDialog } from './PromotionDialog';

export interface ZenBoardProps {
  fen: string;
  orientation: Color;
  /** Colour the local user may move, or null for a read-only board. */
  movableColor: Color | null;
  /** Whether moving is currently allowed (turn, pending request, game over…). */
  interactive: boolean;
  /** Return true if the move was accepted. */
  onMove?: (move: { from: string; to: string; promotion?: PromotionPiece }) => boolean;
  lastMove?: { from: string; to: string } | null;
  checkSquare?: string | null;
  arrows?: Arrow[];
  className?: string;
}

interface Selection {
  fen: string;
  square: string;
}

/**
 * The Chess Zen board: drag-and-drop and click-to-move, legal-move dots,
 * last-move / check highlights and an accessible promotion picker. Rules are
 * validated with chess.js before `onMove` is called.
 */
export function ZenBoard({
  fen,
  orientation,
  movableColor,
  interactive,
  onMove,
  lastMove,
  checkSquare,
  arrows = [],
  className,
}: ZenBoardProps) {
  const t = useT();
  const { prefs, prefersReducedMotion } = usePreferences();
  const boardId = `board-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [selection, setSelection] = useState<Selection | null>(null);
  const [promotion, setPromotion] = useState<{ fen: string; from: string; to: string } | null>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  }, [fen]);

  // Selections belong to the position they were made in.
  const selected = selection && selection.fen === fen ? selection.square : null;
  const pendingPromotion = promotion && promotion.fen === fen ? promotion : null;
  const canMove = Boolean(interactive && movableColor && chess && chess.turn() === movableColor && onMove);

  const targets = useMemo(() => (chess && selected ? legalTargets(chess, selected) : []), [chess, selected]);
  const theme = BOARD_THEMES[prefs.boardTheme];

  const squareStyles = useMemo(
    () =>
      buildSquareStyles({
        theme,
        lastMove,
        selected,
        targets,
        showTargets: prefs.showLegalMoves,
        checkSquare,
      }),
    [theme, lastMove, selected, targets, prefs.showLegalMoves, checkSquare],
  );

  const ownsPiece = useCallback(
    (square: string) => {
      const piece = chess?.get(square as Parameters<Chess['get']>[0]);
      return Boolean(piece && piece.color === movableColor);
    },
    [chess, movableColor],
  );

  const attemptMove = useCallback(
    (from: string, to: string): boolean => {
      if (!chess || !canMove || !onMove) return false;
      if (!legalTargets(chess, from).some((target) => target.to === to)) return false;
      if (isPromotionMove(chess, from, to)) {
        if (prefs.autoQueen) return onMove({ from, to, promotion: 'q' });
        setPromotion({ fen, from, to });
        return false;
      }
      return onMove({ from, to });
    },
    [chess, canMove, onMove, prefs.autoQueen, fen],
  );

  const onSquareClick = useCallback(
    ({ square }: SquareHandlerArgs) => {
      if (!canMove) return;
      if (selected && selected !== square && targets.some((target) => target.to === square)) {
        setSelection(null);
        attemptMove(selected, square);
        return;
      }
      if (selected === square) {
        setSelection(null);
        return;
      }
      setSelection(ownsPiece(square) ? { fen, square } : null);
    },
    [canMove, selected, targets, attemptMove, ownsPiece, fen],
  );

  const onPieceDrop = useCallback(
    ({ sourceSquare, targetSquare }: PieceDropHandlerArgs): boolean => {
      setSelection(null);
      if (!targetSquare || targetSquare === sourceSquare) return false;
      return attemptMove(sourceSquare, targetSquare);
    },
    [attemptMove],
  );

  const onPieceDrag = useCallback(
    ({ square }: PieceHandlerArgs) => {
      if (square && ownsPiece(square)) setSelection({ fen, square });
    },
    [ownsPiece, fen],
  );

  const canDragPiece = useCallback(
    ({ piece }: PieceHandlerArgs) => canMove && piece.pieceType.startsWith(movableColor ?? '-'),
    [canMove, movableColor],
  );

  return (
    <div className={cn('relative w-full select-none', className)}>
      <div
        role="group"
        aria-label={t.game.boardLabel}
        className="overflow-hidden rounded-[14px] shadow-board ring-1 ring-black/5 dark:ring-white/5"
      >
        <Chessboard
          options={{
            id: boardId,
            position: fen,
            boardOrientation: orientation === 'w' ? 'white' : 'black',
            pieces: PIECE_SETS[prefs.pieceSet],
            squareStyles,
            lightSquareStyle: { backgroundColor: theme.light },
            darkSquareStyle: { backgroundColor: theme.dark },
            dropSquareStyle: { boxShadow: `inset 0 0 0 3px ${theme.selected}` },
            showNotation: prefs.showCoordinates,
            // Coordinates take the opposite square colour, so they read on any board theme.
            lightSquareNotationStyle: { color: theme.dark },
            darkSquareNotationStyle: { color: theme.light },
            alphaNotationStyle: { fontSize: '0.62rem', fontWeight: 700, fontFamily: 'var(--font-sans)' },
            numericNotationStyle: { fontSize: '0.62rem', fontWeight: 700, fontFamily: 'var(--font-sans)' },
            showAnimations: prefs.animations && !prefersReducedMotion,
            animationDurationInMs: 180,
            allowDragging: canMove,
            allowDragOffBoard: false,
            dragActivationDistance: 2,
            canDragPiece,
            onPieceDrop,
            onPieceDrag,
            onSquareClick,
            allowDrawingArrows: true,
            arrows,
            clearArrowsOnPositionChange: true,
          }}
        />
      </div>
      <PromotionDialog
        open={Boolean(pendingPromotion)}
        color={movableColor ?? 'w'}
        onSelect={(piece) => {
          const move = pendingPromotion;
          setPromotion(null);
          if (move && onMove) onMove({ from: move.from, to: move.to, promotion: piece });
        }}
        onCancel={() => setPromotion(null)}
      />
    </div>
  );
}
