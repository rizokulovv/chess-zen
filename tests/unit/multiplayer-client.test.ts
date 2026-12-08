import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { derivePosition, optimisticMove, RESYNC_CODES, shouldApplyIncoming } from '@/features/online/reconcile';
import { colorOf, mapGame, mapInvitation, type GameRow } from '@/services/mappers';
import { messageForCode } from '@/services/error-messages';
import { messages } from '@/i18n';
import { START_FEN } from '@/lib/chess/game-utils';

const invoke = vi.fn();
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: true,
  supabase: { functions: { invoke: (...args: unknown[]) => invoke(...args) } },
  requireSupabase: () => ({ functions: { invoke: (...args: unknown[]) => invoke(...args) } }),
}));

const { api, ApiError, callFunction, errorCodeOf } = await import('@/services/functions');

const row = (patch: Partial<GameRow> = {}): GameRow => ({
  id: 'game-1',
  white_player_id: 'w-id',
  black_player_id: 'b-id',
  status: 'active',
  fen: START_FEN,
  pgn: '',
  current_turn: 'w',
  result: null,
  termination: null,
  revision: 0,
  ply_count: 0,
  last_move_from: null,
  last_move_to: null,
  last_move_san: null,
  draw_offered_by: null,
  rematch_requested_by: null,
  rematch_game_id: null,
  previous_game_id: null,
  created_at: '2026-12-08T10:00:00Z',
  updated_at: '2026-12-08T10:00:00Z',
  ended_at: null,
  ...patch,
});

describe('shouldApplyIncoming (revision ordering)', () => {
  it('applies the first state and strictly newer revisions only', () => {
    expect(shouldApplyIncoming(null, { id: 'a', revision: 0 })).toBe(true);
    expect(shouldApplyIncoming({ id: 'a', revision: 3 }, { id: 'a', revision: 4 })).toBe(true);
    expect(shouldApplyIncoming({ id: 'a', revision: 4 }, { id: 'a', revision: 4 })).toBe(false);
    expect(shouldApplyIncoming({ id: 'a', revision: 5 }, { id: 'a', revision: 4 })).toBe(false);
  });

  it('never mixes states of different games', () => {
    expect(shouldApplyIncoming({ id: 'a', revision: 1 }, { id: 'b', revision: 9 })).toBe(false);
  });
});

describe('derivePosition', () => {
  it('replays the server PGN and cross-checks it with the FEN', () => {
    const pgn = '[Event "Chess Zen"]\n\n1. e4 e5 2. Nf3 *';
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
    const derived = derivePosition({ pgn, fen });
    expect(derived.consistent).toBe(true);
    expect(derived.sans).toEqual(['e4', 'e5', 'Nf3']);
    expect(derived.history).toHaveLength(3);
  });

  it('falls back to the authoritative FEN when the PGN disagrees', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1';
    const derived = derivePosition({ pgn: '1. e4 *', fen });
    expect(derived.consistent).toBe(false);
    expect(derived.chess.fen()).toBe(fen);
    expect(derived.sans).toEqual([]);
  });
});

describe('optimisticMove', () => {
  it('validates locally and records the ply it was based on', () => {
    const move = optimisticMove(START_FEN, 0, { from: 'e2', to: 'e4' });
    expect(move).toMatchObject({ from: 'e2', to: 'e4', san: 'e4', basePly: 0, captured: false });
    expect(move?.fenAfter).toContain(' b ');
  });

  it('rejects illegal moves and moves out of turn', () => {
    expect(optimisticMove(START_FEN, 0, { from: 'e2', to: 'e5' })).toBeNull();
    expect(optimisticMove(START_FEN, 0, { from: 'e7', to: 'e5' })).toBeNull();
  });

  it('keeps the chosen promotion piece', () => {
    const move = optimisticMove('8/P6k/8/8/8/8/8/K7 w - - 0 1', 10, { from: 'a7', to: 'a8', promotion: 'n' });
    expect(move?.promotion).toBe('n');
    expect(move?.san).toBe('a8=N');
  });

  it('marks codes that require a resync', () => {
    for (const code of ['stale_state', 'revision_conflict', 'not_your_turn', 'game_not_active']) expect(RESYNC_CODES.has(code)).toBe(true);
    expect(RESYNC_CODES.has('rate_limited')).toBe(false);
  });
});

describe('mappers', () => {
  it('maps rows and keeps known players when a row has no embeds', () => {
    const white = { id: 'w-id', chessId: 'CH-111111', username: 'Ali', avatarUrl: null };
    const game = mapGame(row({ revision: 2, ply_count: 1 }), { white, black: null });
    expect(game).toMatchObject({ id: 'game-1', revision: 2, plyCount: 1, white, black: null, currentTurn: 'w' });
    const embedded = mapGame(row({ white: { id: 'w-id', chess_id: 'CH-111111', username: 'Ali', avatar_url: null }, black: null }));
    expect(embedded.white?.chessId).toBe('CH-111111');
    expect(colorOf(game, 'w-id')).toBe('w');
    expect(colorOf(game, 'b-id')).toBe('b');
    expect(colorOf(game, 'someone-else')).toBeNull();
  });

  it('maps invitations', () => {
    const inv = mapInvitation({
      id: 'i1',
      sender_id: 's',
      recipient_id: 'r',
      status: 'pending',
      game_id: null,
      expires_at: '2026-12-08T10:02:00Z',
      created_at: '2026-12-08T10:00:00Z',
    });
    expect(inv).toMatchObject({ id: 'i1', senderId: 's', recipientId: 'r', status: 'pending', sender: null });
  });
});

describe('Edge Function client', () => {
  beforeEach(() => invoke.mockReset());

  it('unwraps { ok: true, data }', async () => {
    invoke.mockResolvedValue({ data: { ok: true, data: { player: { chessId: 'CH-123456' } } }, error: null });
    await expect(api.lookupPlayer('CH-123456')).resolves.toEqual({ player: { chessId: 'CH-123456' } });
    expect(invoke).toHaveBeenCalledWith('lookup-player', { body: { chessId: 'CH-123456' } });
  });

  it('sends the expected ply with every move', async () => {
    invoke.mockResolvedValue({ data: { ok: true, data: { game: row() } }, error: null });
    await api.submitMove({ gameId: 'g', from: 'e2', to: 'e4', expectedPly: 7 });
    expect(invoke).toHaveBeenCalledWith('submit-move', { body: { gameId: 'g', from: 'e2', to: 'e4', promotion: null, expectedPly: 7 } });
  });

  it('turns HTTP errors into ApiError codes', async () => {
    const response = new Response(JSON.stringify({ ok: false, error: { code: 'not_your_turn' } }), { status: 409 });
    invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError(response) });
    const error = await callFunction('submit-move', {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(errorCodeOf(error)).toBe('not_your_turn');
    expect((error as InstanceType<typeof ApiError>).status).toBe(409);
  });

  it('reports network failures distinctly', async () => {
    invoke.mockResolvedValue({ data: null, error: new FunctionsFetchError(new Error('offline')) });
    expect(errorCodeOf(await callFunction('x', {}).catch((e: unknown) => e))).toBe('network_error');
  });

  it('maps every client-visible code to a message', () => {
    expect(messageForCode('not_your_turn')).toBe(messages.online.notYourTurn);
    expect(messageForCode('duplicate_invitation')).toBe(messages.online.duplicate);
    expect(messageForCode('rate_limited')).toBe(messages.common.rateLimited);
    expect(messageForCode('invitation_expired')).toBe(messages.online.expired);
    expect(messageForCode('something_unknown')).toBe(messages.common.somethingWrongBody);
  });
});
