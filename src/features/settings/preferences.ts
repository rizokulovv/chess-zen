import { readJson, writeJson } from '@/utils/storage';

export type ThemePreference = 'light' | 'dark' | 'system';
export type BoardThemeId = 'zen' | 'matcha' | 'slate' | 'walnut';
export type PieceSetId = 'staunton' | 'modern' | 'volume' | 'classic' | 'ivory' | 'ink';
export type OrientationPreference = 'player' | 'white';

export interface Preferences {
  theme: ThemePreference;
  boardTheme: BoardThemeId;
  pieceSet: PieceSetId;
  orientation: OrientationPreference;
  sound: boolean;
  showLegalMoves: boolean;
  showCoordinates: boolean;
  autoQueen: boolean;
  animations: boolean;
}

export const PREFERENCES_KEY = 'chesszen:prefs';
/**
 * Stored-format version. Each version that changed the default piece set moves data
 * still holding the previous default to the new one, once: v2 introduced `modern`,
 * v3 introduced `staunton` ("Nafis"). Any other stored choice is kept.
 */
export const PREFERENCES_VERSION = 3;

/** The default piece set that data of each older version was written with. */
const PAST_DEFAULT_PIECES: Readonly<Record<number, PieceSetId>> = { 1: 'ivory', 2: 'modern' };

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'system',
  boardTheme: 'zen',
  pieceSet: 'staunton',
  orientation: 'player',
  sound: true,
  showLegalMoves: true,
  showCoordinates: true,
  autoQueen: false,
  animations: true,
};

const THEMES: readonly ThemePreference[] = ['light', 'dark', 'system'];
export const BOARD_THEME_IDS: readonly BoardThemeId[] = ['zen', 'matcha', 'slate', 'walnut'];
export const PIECE_SET_IDS: readonly PieceSetId[] = ['staunton', 'modern', 'volume', 'classic', 'ivory', 'ink'];
const ORIENTATIONS: readonly OrientationPreference[] = ['player', 'white'];

function pick<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** Reads and validates stored preferences; unknown or corrupt values fall back to defaults. */
export function loadPreferences(): Preferences {
  const raw = readJson<Record<string, unknown>>(PREFERENCES_KEY, {});
  const d = DEFAULT_PREFERENCES;
  const storedVersion = typeof raw.version === 'number' ? raw.version : 1;
  const legacyDefaultPieces = storedVersion < PREFERENCES_VERSION && raw.pieceSet === PAST_DEFAULT_PIECES[storedVersion];
  return {
    theme: pick(raw.theme, THEMES, d.theme),
    boardTheme: pick(raw.boardTheme, BOARD_THEME_IDS, d.boardTheme),
    pieceSet: legacyDefaultPieces ? d.pieceSet : pick(raw.pieceSet, PIECE_SET_IDS, d.pieceSet),
    orientation: pick(raw.orientation, ORIENTATIONS, d.orientation),
    sound: bool(raw.sound, d.sound),
    showLegalMoves: bool(raw.showLegalMoves, d.showLegalMoves),
    showCoordinates: bool(raw.showCoordinates, d.showCoordinates),
    autoQueen: bool(raw.autoQueen, d.autoQueen),
    animations: bool(raw.animations, d.animations),
  };
}

export function savePreferences(prefs: Preferences): void {
  writeJson(PREFERENCES_KEY, { ...prefs, version: PREFERENCES_VERSION });
}

export function resolveDark(theme: ThemePreference, systemDark: boolean): boolean {
  return theme === 'dark' || (theme === 'system' && systemDark);
}
