// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { normalizeChessId as serverNormalize } from '../../supabase/functions/_shared/validation';
import { normalizeChessId } from '@/utils/chess-id';
import { formatDate, formatDateTime, safeNextPath, secondsUntil } from '@/utils/format';
import { DEFAULT_PREFERENCES, loadPreferences, PREFERENCES_KEY, PREFERENCES_VERSION, resolveDark, savePreferences } from '@/features/settings/preferences';
import { BOARD_THEMES, buildSquareStyles } from '@/lib/chess/board-themes';
import { fmt, messages } from '@/i18n';

describe('Chess ID normalisation', () => {
  const inputs = ['CH-739281', 'ch 739281', '739281', ' ch-123456789 ', 'CH—555555', 'CH-12345', 'CH-1234567890', 'AB-123456', '', '12a456'];

  it('matches the server implementation exactly', () => {
    for (const input of inputs) expect(normalizeChessId(input)).toBe(serverNormalize(input));
  });

  it('accepts friendly variants and rejects malformed ids', () => {
    expect(normalizeChessId('ch 739281')).toBe('CH-739281');
    expect(normalizeChessId('CH-12345')).toBeNull();
    expect(normalizeChessId("CH-123456' or 1=1")).toBeNull();
  });
});

describe('safeNextPath (open-redirect guard)', () => {
  it('only allows same-origin relative paths', () => {
    expect(safeNextPath('/play/friends')).toBe('/play/friends');
    expect(safeNextPath('/history?tab=ai')).toBe('/history?tab=ai');
    expect(safeNextPath('https://evil.example')).toBe('/dashboard');
    expect(safeNextPath('//evil.example')).toBe('/dashboard');
    expect(safeNextPath('/\\evil.example')).toBe('/dashboard');
    expect(safeNextPath(null)).toBe('/dashboard');
    expect(safeNextPath('', '/')).toBe('/');
  });
});

describe('date formatting', () => {
  it('uses Uzbek month names', () => {
    expect(formatDate('2026-12-08T10:00:00')).toBe('8-dekabr, 2026');
    expect(formatDateTime('2026-03-01T09:05:00', new Date('2026-06-01'))).toBe('1-mart, 09:05');
    expect(formatDateTime('2025-03-01T09:05:00', new Date('2026-06-01'))).toBe('1-mart 2025, 09:05');
    expect(formatDate('nonsense')).toBe('');
  });

  it('counts down to a deadline', () => {
    expect(secondsUntil('2026-12-08T10:02:00Z', Date.parse('2026-12-08T10:00:00Z'))).toBe(120);
    expect(secondsUntil('2026-12-08T10:00:00Z', Date.parse('2026-12-08T10:05:00Z'))).toBe(0);
  });
});

describe('preferences', () => {
  beforeEach(() => localStorage.clear());

  it('round-trips and validates stored values', () => {
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
    savePreferences({ ...DEFAULT_PREFERENCES, theme: 'dark', boardTheme: 'slate', sound: false });
    expect(loadPreferences()).toMatchObject({ theme: 'dark', boardTheme: 'slate', sound: false });
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ theme: 'neon', boardTheme: 42, sound: 'yes', pieceSet: 'ink' }));
    expect(loadPreferences()).toEqual({ ...DEFAULT_PREFERENCES, pieceSet: 'ink' });
    localStorage.setItem(PREFERENCES_KEY, '{broken');
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  it('moves data still holding an older default piece set to the current default once, but keeps other choices', () => {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ theme: 'dark', pieceSet: 'ivory' }));
    expect(loadPreferences()).toMatchObject({ theme: 'dark', pieceSet: 'staunton' });
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ version: 2, pieceSet: 'modern' }));
    expect(loadPreferences().pieceSet).toBe('staunton');
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ version: 2, pieceSet: 'volume' }));
    expect(loadPreferences().pieceSet).toBe('volume');

    savePreferences({ ...DEFAULT_PREFERENCES, pieceSet: 'modern' });
    expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? '{}')).toMatchObject({ version: PREFERENCES_VERSION });
    expect(loadPreferences().pieceSet).toBe('modern');
    savePreferences({ ...DEFAULT_PREFERENCES, pieceSet: 'ivory' });
    expect(loadPreferences().pieceSet).toBe('ivory');
  });

  it('resolves the system theme', () => {
    expect(resolveDark('system', true)).toBe(true);
    expect(resolveDark('system', false)).toBe(false);
    expect(resolveDark('light', true)).toBe(false);
    expect(resolveDark('dark', false)).toBe(true);
  });
});

describe('board highlights', () => {
  const theme = BOARD_THEMES.zen;

  it('highlights last move, selection, check and legal targets', () => {
    const styles = buildSquareStyles({
      theme,
      lastMove: { from: 'e2', to: 'e4' },
      selected: 'g1',
      targets: [
        { to: 'f3', capture: false },
        { to: 'e4', capture: true },
      ],
      checkSquare: 'e8',
    });
    expect(styles.e2?.background).toBe(theme.highlight);
    expect(styles.g1?.background).toBe(theme.selected);
    expect(styles.f3?.background).toContain('radial-gradient');
    // Capture ring layered on top of the last-move highlight.
    expect(styles.e4?.background).toContain(theme.highlight);
    expect(styles.e4?.background).toContain('radial-gradient');
    // The default board overrides the glow so check stays visible on its red squares.
    expect(styles.e8?.background).toBe(theme.checkBackground);
  });

  it('falls back to a glow in the theme colour when there is no override', () => {
    const plain = BOARD_THEMES.slate;
    expect(plain.checkBackground).toBeUndefined();
    expect(buildSquareStyles({ theme: plain, checkSquare: 'e1' }).e1?.background).toContain(plain.check);
  });

  it('can hide legal-move dots', () => {
    const styles = buildSquareStyles({ theme, targets: [{ to: 'f3', capture: false }], showTargets: false });
    expect(styles.f3).toBeUndefined();
  });
});

describe('i18n', () => {
  it('fills placeholders and leaves unknown ones', () => {
    expect(fmt(messages.online.expiresIn, { s: 42 })).toBe('42 soniya qoldi');
    expect(fmt('{a} {b}', { a: 1 })).toBe('1 {b}');
  });

  it('has a reason text for every termination', () => {
    for (const key of ['checkmate', 'stalemate', 'threefold_repetition', 'insufficient_material', 'fifty_move_rule', 'resignation', 'draw_agreement'] as const) {
      expect(messages.game.reasons[key]).toBeTruthy();
    }
  });
});
