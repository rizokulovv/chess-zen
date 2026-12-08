import type { CSSProperties } from 'react';
import type { BoardThemeId } from '@/features/settings/preferences';

export interface BoardTheme {
  light: string;
  dark: string;
  /** Last-move highlight (selection uses `selected`). */
  highlight: string;
  selected: string;
  dot: string;
  check: string;
  /** Optional full background for the checked king's square (overrides the `check` glow). */
  checkBackground?: string;
  hintArrow: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  // Default "Cherry Cola" board: palette pink and red squares with golden move
  // highlights, which stay visible on both square colours.
  zen: {
    light: '#ffe7ea',
    dark: '#c22d47',
    highlight: 'rgba(255, 196, 87, 0.62)',
    selected: 'rgba(255, 178, 60, 0.74)',
    dot: 'rgba(43, 1, 11, 0.34)',
    check: '255, 64, 96',
    // A red glow alone disappears on red squares: a bright gold core with a red rim
    // stands out on both square colours.
    checkBackground:
      'radial-gradient(circle, rgba(255, 250, 235, 0.95) 0%, rgba(255, 205, 70, 0.9) 32%, rgba(255, 46, 84, 0.75) 54%, rgba(255, 46, 84, 0) 74%)',
    hintArrow: 'rgba(43, 1, 11, 0.82)',
  },
  matcha: {
    light: '#e9ecda',
    dark: '#8fa578',
    highlight: 'rgba(214, 196, 98, 0.55)',
    selected: 'rgba(196, 176, 74, 0.62)',
    dot: 'rgba(30, 40, 24, 0.24)',
    check: '196, 74, 58',
    hintArrow: 'rgba(60, 88, 52, 0.85)',
  },
  slate: {
    light: '#e2e4e2',
    dark: '#8b989b',
    highlight: 'rgba(124, 164, 108, 0.55)',
    selected: 'rgba(104, 148, 92, 0.64)',
    dot: 'rgba(24, 30, 34, 0.24)',
    check: '196, 74, 58',
    hintArrow: 'rgba(76, 116, 82, 0.85)',
  },
  walnut: {
    light: '#ecd9bb',
    dark: '#a67b57',
    highlight: 'rgba(132, 166, 96, 0.55)',
    selected: 'rgba(112, 150, 80, 0.62)',
    dot: 'rgba(42, 30, 20, 0.24)',
    check: '196, 74, 58',
    hintArrow: 'rgba(72, 108, 64, 0.85)',
  },
};

export interface SquareStyleInput {
  theme: BoardTheme;
  lastMove?: { from: string; to: string } | null;
  selected?: string | null;
  targets?: { to: string; capture: boolean }[];
  showTargets?: boolean;
  checkSquare?: string | null;
}

/** Builds react-chessboard `squareStyles` for highlights. Pure and unit-tested. */
export function buildSquareStyles({
  theme,
  lastMove,
  selected,
  targets = [],
  showTargets = true,
  checkSquare,
}: SquareStyleInput): Record<string, CSSProperties> {
  const styles: Record<string, CSSProperties> = {};
  const add = (square: string, style: CSSProperties) => {
    const existing = styles[square];
    styles[square] = existing
      ? { ...existing, ...style, background: [style.background, existing.background].filter(Boolean).join(', ') }
      : style;
  };

  if (lastMove) {
    add(lastMove.from, { background: theme.highlight });
    add(lastMove.to, { background: theme.highlight });
  }
  if (checkSquare) {
    add(checkSquare, {
      background:
        theme.checkBackground ??
        `radial-gradient(circle, rgba(${theme.check}, 0.9) 0%, rgba(${theme.check}, 0.45) 38%, rgba(${theme.check}, 0) 72%)`,
    });
  }
  if (selected) add(selected, { background: theme.selected });
  if (showTargets) {
    for (const target of targets) {
      add(target.to, {
        background: target.capture
          ? `radial-gradient(circle, transparent 58%, ${theme.dot} 60%, ${theme.dot} 72%, transparent 74%)`
          : `radial-gradient(circle, ${theme.dot} 17%, transparent 19%)`,
        cursor: 'pointer',
      });
    }
  }
  return styles;
}
