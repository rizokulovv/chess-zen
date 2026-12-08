import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import { usePreferences } from '@/features/settings/preferences-context';
import { buildLocalPgn, kingSquare, opposite, type Outcome } from '@/lib/chess/game-utils';
import { soundForMove, sounds, type SoundKind } from '@/lib/chess/sounds';
import { SearchAbortedError } from '@/lib/stockfish/engine';
import { AI_LEVELS, HINT_STRENGTH } from '@/lib/stockfish/levels';
import { uciToMove } from '@/lib/stockfish/uci';
import { messages } from '@/i18n';
import type { Color, PromotionPiece } from '@/types/domain';
import { randomId } from '@/utils/storage';
import { aiOutcome, createAiGame, replaySans, undo as undoState, undoCount, type AiGameState } from './ai-game';
import { clearCurrentAiGame, recordAiGame, saveCurrentAiGame } from './ai-storage';
import { useStockfish, type EngineStatus } from './useStockfish';

export interface AiHint {
  gameId: string;
  ply: number;
  from: string;
  to: string;
  san: string;
}

export interface AiGameController {
  game: AiGameState;
  fen: string;
  history: Move[];
  outcome: Outcome;
  turn: Color;
  aiColor: Color;
  engineStatus: EngineStatus;
  engineFailed: boolean;
  thinking: boolean;
  hint: AiHint | null;
  hintLoading: boolean;
  canUndo: boolean;
  lastMove: { from: string; to: string } | null;
  checkSquare: string | null;
  playerMove: (move: { from: string; to: string; promotion?: PromotionPiece }) => boolean;
  undo: () => void;
  requestHint: () => Promise<'ok' | 'unavailable'>;
  restart: () => void;
  resign: () => void;
  retryEngine: () => void;
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Game loop for "play against the computer": the player's moves are validated
 * with chess.js, Stockfish replies from a Web Worker, and every change is
 * persisted locally so a reload resumes the game.
 */
export function useAiGame(initial: AiGameState): AiGameController {
  const { prefs } = usePreferences();
  const { engineRef, status: engineStatus } = useStockfish();
  const [game, setGame] = useState<AiGameState>(initial);
  const [hint, setHint] = useState<AiHint | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [engineFailed, setEngineFailed] = useState(false);
  const hintAbort = useRef<AbortController | null>(null);

  const soundOn = useRef(prefs.sound);
  useEffect(() => {
    soundOn.current = prefs.sound;
  }, [prefs.sound]);
  const play = useCallback((kind: SoundKind) => {
    if (soundOn.current) sounds.play(kind);
  }, []);

  const chess = useMemo(() => replaySans(game.sans), [game.sans]);
  const fen = chess.fen();
  const history = useMemo(() => chess.history({ verbose: true }), [chess]);
  const outcome = useMemo(() => aiOutcome(game, chess), [game, chess]);
  const turn = chess.turn();
  const aiColor = opposite(game.playerColor);
  const thinking = engineStatus === 'ready' && !engineFailed && !outcome.over && turn === aiColor;

  // Persist after every change so a reload continues the same game.
  useEffect(() => {
    if (outcome.over) clearCurrentAiGame();
    else saveCurrentAiGame(game);
  }, [game, outcome.over]);

  // Archive finished games (idempotent: the record id is the game id).
  useEffect(() => {
    if (!outcome.over) return;
    const level = messages.ai.levels[game.level].name;
    const computer = `${messages.ai.computer} (${level})`;
    recordAiGame({
      id: game.id,
      level: game.level,
      playerColor: game.playerColor,
      result: outcome.result,
      termination: outcome.termination,
      pgn: buildLocalPgn(game.sans, {
        white: game.playerColor === 'w' ? messages.common.you : computer,
        black: game.playerColor === 'b' ? messages.common.you : computer,
        event: messages.app.name,
        result: outcome.result,
        date: new Date(game.startedAt),
      }),
      moveCount: game.sans.length,
      finishedAt: new Date().toISOString(),
    });
  }, [outcome, game]);

  // Computer's turn: search, wait a natural minimum delay, then play.
  useEffect(() => {
    if (!thinking) return;
    const engine = engineRef.current;
    if (!engine) return;
    const controller = new AbortController();
    const strength = AI_LEVELS[game.level];
    const started = performance.now();
    const gameId = game.id;
    const ply = game.sans.length;
    const position = fen;

    engine
      .bestMove(position, strength, controller.signal)
      .then(async (uci) => {
        const wait = strength.minReplyDelayMs - (performance.now() - started);
        if (wait > 0) await delay(wait);
        if (controller.signal.aborted || !uci) return;
        const parsed = uciToMove(uci);
        if (!parsed) throw new Error(`unparseable engine move ${uci}`);
        const board = new Chess(position);
        const move = board.move(parsed);
        setGame((current) => (current.id === gameId && current.sans.length === ply ? { ...current, sans: [...current.sans, move.san] } : current));
        play(soundForMove(move, board.isGameOver()));
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || error instanceof SearchAbortedError) return;
        console.error('engine search failed', error);
        setEngineFailed(true);
      });

    return () => controller.abort();
  }, [thinking, fen, game.id, game.level, game.sans.length, engineRef, play]);

  const playerMove = useCallback(
    (move: { from: string; to: string; promotion?: PromotionPiece }): boolean => {
      if (outcome.over || turn !== game.playerColor) return false;
      let san: string;
      let played: Move;
      try {
        played = new Chess(fen).move({ from: move.from, to: move.to, promotion: move.promotion });
        san = played.san;
      } catch {
        play('illegal');
        return false;
      }
      hintAbort.current?.abort();
      const nextSans = [...game.sans, san];
      const ended = aiOutcome({ ...game, sans: nextSans }, replaySans(nextSans)).over;
      const ply = game.sans.length;
      setGame((current) => (current.id === game.id && current.sans.length === ply ? { ...current, sans: nextSans } : current));
      play(soundForMove(played, ended));
      return true;
    },
    [outcome.over, turn, game, fen, play],
  );

  const undo = useCallback(() => {
    if (outcome.over) return;
    hintAbort.current?.abort();
    setGame((current) => undoState(current));
  }, [outcome.over]);

  const requestHint = useCallback(async (): Promise<'ok' | 'unavailable'> => {
    const engine = engineRef.current;
    if (!engine || engineStatus !== 'ready' || outcome.over || turn !== game.playerColor) return 'unavailable';
    hintAbort.current?.abort();
    const controller = new AbortController();
    hintAbort.current = controller;
    const gameId = game.id;
    const ply = game.sans.length;
    const position = fen;
    setHintLoading(true);
    try {
      const uci = await engine.bestMove(position, HINT_STRENGTH, controller.signal);
      const parsed = uci ? uciToMove(uci) : null;
      if (!parsed || controller.signal.aborted) return 'unavailable';
      const san = new Chess(position).move(parsed).san;
      setHint({ gameId, ply, from: parsed.from, to: parsed.to, san });
      return 'ok';
    } catch (error) {
      if (!(error instanceof SearchAbortedError)) console.error('hint failed', error);
      return 'unavailable';
    } finally {
      if (hintAbort.current === controller) hintAbort.current = null;
      setHintLoading(false);
    }
  }, [engineRef, engineStatus, outcome.over, turn, game.playerColor, game.id, game.sans.length, fen]);

  const restart = useCallback(() => {
    hintAbort.current?.abort();
    const next = createAiGame(game.level, game.colorChoice, { id: randomId(), now: new Date(), random: Math.random });
    setGame(next);
    setEngineFailed(false);
    engineRef.current?.newGame().catch(() => undefined);
  }, [game.level, game.colorChoice, engineRef]);

  const resign = useCallback(() => {
    if (outcome.over) return;
    hintAbort.current?.abort();
    setGame((current) => ({ ...current, resigned: true }));
    play('end');
  }, [outcome.over, play]);

  const retryEngine = useCallback(() => setEngineFailed(false), []);

  const last = history.at(-1);
  const activeHint = hint && hint.gameId === game.id && hint.ply === game.sans.length && !outcome.over ? hint : null;

  return {
    game,
    fen,
    history,
    outcome,
    turn,
    aiColor,
    engineStatus,
    engineFailed,
    thinking,
    hint: activeHint,
    hintLoading,
    canUndo: !outcome.over && undoCount(game) > 0,
    lastMove: last ? { from: last.from, to: last.to } : null,
    checkSquare: chess.inCheck() ? kingSquare(chess, turn) : null,
    playerMove,
    undo,
    requestHint,
    restart,
    resign,
    retryEngine,
  };
}
