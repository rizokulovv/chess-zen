import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase/client';
import { usePreferences } from '@/features/settings/preferences-context';
import { useToast } from '@/components/ui/toast-context';
import { capturedPieces, kingSquare } from '@/lib/chess/game-utils';
import { soundForMove, sounds } from '@/lib/chess/sounds';
import { useT } from '@/i18n';
import { messageForCode } from '@/services/error-messages';
import { api, errorCodeOf, type DrawAction, type RematchAction } from '@/services/functions';
import { fetchGame } from '@/services/games';
import { colorOf, mapGame, type GameRow } from '@/services/mappers';
import type { Color, OnlineGame, PlayerSummary, PromotionPiece } from '@/types/domain';
import { derivePosition, optimisticMove, RESYNC_CODES, shouldApplyIncoming, type PendingMove } from './reconcile';

export type Connection = 'connecting' | 'live' | 'reconnecting';
export type GameAction = 'resign' | 'draw' | 'rematch';

/** Safety-net polling: slow while Realtime is healthy, fast while it is not. */
const POLL_LIVE_MS = 30_000;
const POLL_DEGRADED_MS = 4_000;

export function useOnlineGame(gameId: string, userId: string) {
  const t = useT();
  const toast = useToast();
  const { prefs } = usePreferences();
  const [game, setGame] = useState<OnlineGame | null>(null);
  const [loadError, setLoadError] = useState<'not_found' | 'error' | null>(null);
  const [pending, setPending] = useState<PendingMove | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [presentIds, setPresentIds] = useState<string[]>([]);
  const [busy, setBusy] = useState<GameAction | null>(null);

  const gameRef = useRef<OnlineGame | null>(null);
  useEffect(() => {
    gameRef.current = game;
  }, [game]);
  const soundOn = useRef(prefs.sound);
  useEffect(() => {
    soundOn.current = prefs.sound;
  }, [prefs.sound]);

  /** Applies a server state if it is newer than what we show (keeps known player names). */
  const apply = useCallback((incoming: OnlineGame) => {
    setGame((current) => {
      if (!shouldApplyIncoming(current, incoming)) return current;
      return { ...incoming, white: incoming.white ?? current?.white ?? null, black: incoming.black ?? current?.black ?? null };
    });
  }, []);

  const applyRow = useCallback((row: GameRow) => apply(mapGame(row)), [apply]);

  const refresh = useCallback(async () => {
    try {
      const fresh = await fetchGame(gameId);
      if (fresh) {
        setLoadError(null);
        apply(fresh);
      } else if (!gameRef.current) {
        setLoadError('not_found');
      }
    } catch (error) {
      console.error('game refresh failed', error);
      if (!gameRef.current) setLoadError('error');
    }
  }, [gameId, apply]);

  // Initial load.
  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
  }, [refresh]);

  // Private Realtime channel: row updates (RLS-filtered) + opponent presence.
  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let disposed = false;
    let channel: RealtimeChannel | null = null;
    let lostConnection = false;

    void (async () => {
      try {
        await client.realtime.setAuth();
      } catch {
        /* the socket retries with the next token refresh */
      }
      if (disposed) return;
      const ch = client.channel(`game:${gameId}`, { config: { private: true, presence: { key: userId } } });
      channel = ch;
      ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${gameId}` }, (payload) => {
        const row = payload.new as Partial<GameRow>;
        if (typeof row.revision !== 'number') return;
        const current = gameRef.current;
        if (current && row.revision <= current.revision) return;
        // Unchanged TOASTed columns (a long PGN) may be omitted from the event: re-read then.
        if (typeof row.pgn === 'string' && typeof row.fen === 'string' && typeof row.id === 'string') applyRow(row as GameRow);
        else void refresh();
      })
        .on('presence', { event: 'sync' }, () => {
          setPresentIds(Object.keys(ch.presenceState()));
        })
        .subscribe((status) => {
          if (disposed) return;
          if (status === 'SUBSCRIBED') {
            setConnection('live');
            void ch.track({ online_at: new Date().toISOString() });
            if (lostConnection) toast.show({ id: `reconnected-${gameId}`, tone: 'success', title: t.online.reconnected });
            lostConnection = false;
            void refresh();
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            lostConnection = true;
            setConnection('reconnecting');
            setPresentIds([]);
          }
        });
    })();

    return () => {
      disposed = true;
      if (channel) void client.removeChannel(channel);
    };
  }, [gameId, userId, applyRow, refresh, toast, t]);

  // Polling fallback + catch-up when the tab becomes visible or the network returns.
  useEffect(() => {
    const interval = connection === 'live' ? POLL_LIVE_MS : POLL_DEGRADED_MS;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, interval);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const onOnline = () => void refresh();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
    };
  }, [connection, refresh]);

  const myColor: Color | null = game ? colorOf(game, userId) : null;

  // Sounds for the opponent's moves and for the game ending.
  const seen = useRef<{ ply: number; status: string } | null>(null);
  useEffect(() => {
    if (!game) return;
    const prev = seen.current;
    seen.current = { ply: game.plyCount, status: game.status };
    if (!prev || !soundOn.current) return;
    const ended = prev.status === 'active' && game.status !== 'active';
    if (game.plyCount > prev.ply && game.currentTurn === myColor && game.lastMoveSan) {
      sounds.play(soundForMove({ san: game.lastMoveSan, captured: game.lastMoveSan.includes('x') ? 'p' : undefined }, ended));
    } else if (ended) {
      sounds.play('end');
    }
  }, [game, myColor]);

  const submitMove = useCallback(
    (move: { from: string; to: string; promotion?: PromotionPiece }): boolean => {
      const current = gameRef.current;
      if (!current || current.status !== 'active' || pending || colorOf(current, userId) !== current.currentTurn) return false;
      const optimistic = optimisticMove(current.fen, current.plyCount, move);
      if (!optimistic) {
        if (soundOn.current) sounds.play('illegal');
        return false;
      }
      setPending(optimistic);
      if (soundOn.current) sounds.play(optimistic.san.includes('+') ? 'check' : optimistic.captured ? 'capture' : 'move');
      api
        .submitMove({ gameId, from: optimistic.from, to: optimistic.to, promotion: optimistic.promotion ?? null, expectedPly: optimistic.basePly })
        .then(({ game: row }) => applyRow(row))
        .catch((error: unknown) => {
          const code = errorCodeOf(error);
          toast.error(t.online.moveRejected, messageForCode(code, t));
          if (soundOn.current) sounds.play('illegal');
          if (RESYNC_CODES.has(code) || code === 'network_error') void refresh();
        })
        .finally(() => setPending(null));
      return true;
    },
    [gameId, userId, pending, applyRow, refresh, toast, t],
  );

  const runAction = useCallback(
    async <T extends { game: GameRow }>(kind: GameAction, request: () => Promise<T>): Promise<T | null> => {
      setBusy(kind);
      try {
        const result = await request();
        applyRow(result.game);
        return result;
      } catch (error) {
        const code = errorCodeOf(error);
        toast.error(messageForCode(code, t));
        if (RESYNC_CODES.has(code) || code.startsWith('draw_') || code.startsWith('rematch_') || code.startsWith('no_')) void refresh();
        return null;
      } finally {
        setBusy(null);
      }
    },
    [applyRow, refresh, toast, t],
  );

  const resign = useCallback(() => runAction('resign', () => api.resign(gameId)), [runAction, gameId]);
  const draw = useCallback((action: DrawAction) => runAction('draw', () => api.draw(gameId, action)), [runAction, gameId]);
  const rematch = useCallback((action: RematchAction) => runAction('rematch', () => api.rematch(gameId, action)), [runAction, gameId]);

  const position = useMemo(() => (game ? derivePosition(game) : null), [game]);
  const captured = useMemo(() => capturedPieces(position?.history ?? []), [position]);

  const opponent: PlayerSummary | null = game && myColor ? (myColor === 'w' ? game.black : game.white) : null;
  const opponentId = game && myColor ? (myColor === 'w' ? game.blackPlayerId : game.whitePlayerId) : null;
  const displayFen = pending?.fenAfter ?? game?.fen ?? null;
  const lastMove = pending
    ? { from: pending.from, to: pending.to }
    : game?.lastMoveFrom && game.lastMoveTo
      ? { from: game.lastMoveFrom, to: game.lastMoveTo }
      : null;
  const checkSquare = !pending && position?.chess.inCheck() ? kingSquare(position.chess, position.chess.turn()) : null;

  return {
    game,
    loadError,
    connection,
    myColor,
    opponent,
    opponentOnline: opponentId ? presentIds.includes(opponentId) : false,
    pending,
    busy,
    position,
    captured,
    displayFen,
    lastMove,
    checkSquare,
    isMyTurn: Boolean(game && game.status === 'active' && myColor === game.currentTurn && !pending),
    submitMove,
    resign,
    draw,
    rematch,
    refresh,
  };
}
