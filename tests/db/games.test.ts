import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb, type Tx } from './harness';

let t: TestDb;
let alice: string;
let bob: string;
let mallory: string;

interface GameRow {
  id: string;
  white_player_id: string;
  black_player_id: string;
  status: string;
  fen: string;
  pgn: string;
  current_turn: 'w' | 'b';
  result: string | null;
  termination: string | null;
  revision: number;
  ply_count: number;
  last_move_from: string | null;
  last_move_to: string | null;
  draw_offered_by: string | null;
  rematch_requested_by: string | null;
  rematch_game_id: string | null;
  previous_game_id: string | null;
}

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

beforeAll(async () => {
  t = await createTestDb();
  alice = await t.createUser({ full_name: 'Alice' });
  bob = await t.createUser({ full_name: 'Bob' });
  mallory = await t.createUser({ full_name: 'Mallory' });
});
afterAll(async () => {
  await t.close();
});

async function newGame(white = alice, black = bob): Promise<GameRow> {
  const res = await t.db.query<GameRow>(
    'insert into public.games (white_player_id, black_player_id) values ($1, $2) returning *',
    [white, black],
  );
  return res.rows[0];
}

function applyMove(
  tx: Tx,
  game: string,
  player: string,
  revision: number,
  m: { from: string; to: string; san: string; fen: string; pgn?: string; status?: string; result?: string | null; termination?: string | null },
) {
  return tx.query<GameRow>(
    'select * from public.apply_move($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)',
    [game, player, revision, m.from, m.to, null, m.san, m.fen, m.pgn ?? `1. ${m.san} *`, m.status ?? 'active', m.result ?? null, m.termination ?? null],
  );
}

const e4 = { from: 'e2', to: 'e4', san: 'e4', fen: AFTER_E4 };
const e5 = { from: 'e7', to: 'e5', san: 'e5', fen: AFTER_E5 };

describe('apply_move (atomic, server-only move persistence)', () => {
  let game: GameRow;
  beforeEach(async () => {
    game = await newGame();
  });

  it('persists a move, flips the turn and bumps revision + ply', async () => {
    const res = await t.asService((tx) => applyMove(tx, game.id, alice, 0, e4));
    const g = res.rows[0];
    expect(g.fen).toBe(AFTER_E4);
    expect(g.current_turn).toBe('b');
    expect(g.revision).toBe(1);
    expect(g.ply_count).toBe(1);
    expect([g.last_move_from, g.last_move_to]).toEqual(['e2', 'e4']);

    const moves = await t.db.query<{ move_number: number; san: string; player_id: string }>(
      'select * from public.game_moves where game_id = $1',
      [game.id],
    );
    expect(moves.rows).toEqual([expect.objectContaining({ move_number: 1, san: 'e4', player_id: alice })]);
  });

  it('rejects a move when it is not the player’s turn', async () => {
    expect(await t.errorOf(() => t.asService((tx) => applyMove(tx, game.id, bob, 0, e5)))).toBe('not_your_turn');
  });

  it('rejects a move from a non-participant', async () => {
    expect(await t.errorOf(() => t.asService((tx) => applyMove(tx, game.id, mallory, 0, e4)))).toBe('not_participant');
  });

  it('rejects an inconsistent FEN (side to move must flip)', async () => {
    const bad = { ...e4, fen: AFTER_E4.replace(' b ', ' w ') };
    expect(await t.errorOf(() => t.asService((tx) => applyMove(tx, game.id, alice, 0, bad)))).toBe('invalid_fen');
  });

  it('protects against concurrent submissions with the revision number', async () => {
    // Two requests both read revision 0 and race. Only the first may win.
    const first = await t.asService((tx) => applyMove(tx, game.id, alice, 0, e4));
    expect(first.rows[0].revision).toBe(1);
    const second = await t.errorOf(() =>
      t.asService((tx) => applyMove(tx, game.id, alice, 0, { from: 'd2', to: 'd4', san: 'd4', fen: AFTER_E4 })),
    );
    expect(second).toMatch(/not_your_turn|revision_conflict/);

    // Same side, stale revision → conflict, nothing persisted.
    await t.asService((tx) => applyMove(tx, game.id, bob, 1, e5));
    const stale = await t.errorOf(() =>
      t.asService((tx) =>
        applyMove(tx, game.id, alice, 1, { from: 'g1', to: 'f3', san: 'Nf3', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2' }),
      ),
    );
    expect(stale).toBe('revision_conflict');
    const { rows } = await t.db.query('select * from public.game_moves where game_id = $1', [game.id]);
    expect(rows).toHaveLength(2);
  });

  it('finishes the game when the server reports a final outcome', async () => {
    const res = await t.asService((tx) =>
      applyMove(tx, game.id, alice, 0, { ...e4, status: 'finished', result: '1-0', termination: 'checkmate' }),
    );
    expect(res.rows[0]).toMatchObject({ status: 'finished', result: '1-0', termination: 'checkmate' });
    expect(await t.errorOf(() => t.asService((tx) => applyMove(tx, game.id, bob, 1, e5)))).toBe('game_not_active');
  });

  it('rejects an incoherent outcome', async () => {
    const err = await t.errorOf(() => t.asService((tx) => applyMove(tx, game.id, alice, 0, { ...e4, status: 'finished' })));
    expect(err).toBe('invalid_outcome');
  });

  it('keeps the move log append-only, but cascades when a game is deleted', async () => {
    await t.asService((tx) => applyMove(tx, game.id, alice, 0, e4));
    expect(await t.errorOf(() => t.asService((tx) => tx.query(`update public.game_moves set san = 'Qh5' where game_id = $1`, [game.id])))).toMatch(
      /append_only_table/,
    );
    expect(await t.errorOf(() => t.asService((tx) => tx.query('delete from public.game_moves where game_id = $1', [game.id])))).toMatch(
      /append_only_table/,
    );
    await t.db.query('delete from public.games where id = $1', [game.id]);
    const { rows } = await t.db.query('select * from public.game_moves where game_id = $1', [game.id]);
    expect(rows).toHaveLength(0);
  });
});

describe('resignation', () => {
  it('ends the game in favour of the opponent and stamps the PGN result', async () => {
    const game = await newGame();
    await t.asService((tx) => applyMove(tx, game.id, alice, 0, { ...e4, pgn: '[Result "*"]\n\n1. e4 *' }));
    const res = await t.asService((tx) => tx.query<GameRow>('select * from public.resign_game($1, $2)', [game.id, bob]));
    expect(res.rows[0]).toMatchObject({ status: 'finished', result: '1-0', termination: 'resignation' });
    expect(res.rows[0].pgn).toBe('[Result "1-0"]\n\n1. e4 1-0');
    expect(await t.errorOf(() => t.asService((tx) => tx.query('select public.resign_game($1, $2)', [game.id, alice])))).toBe(
      'game_not_active',
    );
  });

  it('cannot be triggered by an outsider', async () => {
    const game = await newGame();
    expect(await t.errorOf(() => t.asService((tx) => tx.query('select public.resign_game($1, $2)', [game.id, mallory])))).toBe(
      'not_participant',
    );
  });
});

describe('draw offers', () => {
  const draw = (game: string, user: string, action: string) =>
    t.asService((tx) => tx.query<GameRow>('select * from public.handle_draw($1, $2, $3)', [game, user, action]));

  it('offer → accept by the opponent ends the game as a draw', async () => {
    const game = await newGame();
    const offered = await draw(game.id, alice, 'offer');
    expect(offered.rows[0].draw_offered_by).toBe(alice);
    expect(await t.errorOf(() => draw(game.id, alice, 'accept'))).toBe('no_draw_offer');
    const accepted = await draw(game.id, bob, 'accept');
    expect(accepted.rows[0]).toMatchObject({ status: 'finished', result: '1/2-1/2', termination: 'draw_agreement' });
  });

  it('decline and cancel clear the offer; duplicate offers are rejected', async () => {
    const game = await newGame();
    await draw(game.id, alice, 'offer');
    expect(await t.errorOf(() => draw(game.id, alice, 'offer'))).toBe('draw_already_offered');
    const declined = await draw(game.id, bob, 'decline');
    expect(declined.rows[0].draw_offered_by).toBeNull();
    expect(declined.rows[0].status).toBe('active');

    await draw(game.id, bob, 'offer');
    expect(await t.errorOf(() => draw(game.id, alice, 'cancel'))).toBe('no_draw_offer');
    const cancelled = await draw(game.id, bob, 'cancel');
    expect(cancelled.rows[0].draw_offered_by).toBeNull();
  });

  it('mutual offers result in an agreed draw', async () => {
    const game = await newGame();
    await draw(game.id, alice, 'offer');
    const res = await draw(game.id, bob, 'offer');
    expect(res.rows[0].result).toBe('1/2-1/2');
  });

  it('making a move implicitly withdraws a pending offer', async () => {
    const game = await newGame();
    await draw(game.id, bob, 'offer');
    const res = await t.asService((tx) => applyMove(tx, game.id, alice, 1, e4));
    expect(res.rows[0].draw_offered_by).toBeNull();
  });

  it('outsiders cannot offer or accept draws', async () => {
    const game = await newGame();
    expect(await t.errorOf(() => draw(game.id, mallory, 'offer'))).toBe('not_participant');
  });
});

describe('rematch', () => {
  const rematch = (game: string, user: string, action: string) =>
    t.asService((tx) => tx.query<GameRow>('select * from public.handle_rematch($1, $2, $3)', [game, user, action]));

  it('is only possible after the game has ended', async () => {
    const game = await newGame();
    expect(await t.errorOf(() => rematch(game.id, alice, 'request'))).toBe('game_still_active');
  });

  it('request → accept creates a new game with colours swapped', async () => {
    const game = await newGame();
    await t.asService((tx) => tx.query('select public.resign_game($1, $2)', [game.id, alice]));
    const requested = await rematch(game.id, alice, 'request');
    expect(requested.rows[0].rematch_requested_by).toBe(alice);
    expect(await t.errorOf(() => rematch(game.id, alice, 'accept'))).toBe('no_rematch_request');

    const accepted = await rematch(game.id, bob, 'accept');
    const newId = accepted.rows[0].rematch_game_id;
    expect(newId).toBeTruthy();
    const { rows } = await t.db.query<GameRow>('select * from public.games where id = $1', [newId]);
    expect(rows[0]).toMatchObject({
      white_player_id: bob,
      black_player_id: alice,
      status: 'active',
      previous_game_id: game.id,
    });
    expect(await t.errorOf(() => rematch(game.id, alice, 'request'))).toBe('rematch_already_created');
  });

  it('can be declined', async () => {
    const game = await newGame();
    await t.asService((tx) => tx.query('select public.resign_game($1, $2)', [game.id, bob]));
    await rematch(game.id, bob, 'request');
    const declined = await rematch(game.id, alice, 'decline');
    expect(declined.rows[0].rematch_requested_by).toBeNull();
    expect(declined.rows[0].rematch_game_id).toBeNull();
  });
});

describe('game privacy and authorisation (RLS)', () => {
  let game: GameRow;
  beforeAll(async () => {
    game = await newGame();
    await t.asService((tx) => applyMove(tx, game.id, alice, 0, e4));
  });

  it('participants can read the game and its moves', async () => {
    const g = await t.asUser(bob, (tx) => tx.query('select * from public.games where id = $1', [game.id]));
    const m = await t.asUser(bob, (tx) => tx.query('select * from public.game_moves where game_id = $1', [game.id]));
    expect(g.rows).toHaveLength(1);
    expect(m.rows).toHaveLength(1);
  });

  it('other users cannot access a private game or its moves', async () => {
    const g = await t.asUser(mallory, (tx) => tx.query('select * from public.games where id = $1', [game.id]));
    const m = await t.asUser(mallory, (tx) => tx.query('select * from public.game_moves where game_id = $1', [game.id]));
    expect(g.rows).toHaveLength(0);
    expect(m.rows).toHaveLength(0);
    expect(await t.errorOf(() => t.asAnon((tx) => tx.query('select * from public.games')))).toMatch(/permission denied/);
  });

  it('players cannot write game state directly (no forged moves, results or turns)', async () => {
    const attempts = [
      () => t.asUser(alice, (tx) => tx.query(`update public.games set result = '1-0', status = 'finished', termination = 'checkmate' where id = $1`, [game.id])),
      () => t.asUser(bob, (tx) => tx.query(`update public.games set current_turn = 'b' where id = $1`, [game.id])),
      () =>
        t.asUser(bob, (tx) =>
          tx.query(
            `insert into public.game_moves (game_id, player_id, move_number, from_square, to_square, san, fen_after) values ($1, $2, 2, 'e7', 'e5', 'e5', 'x')`,
            [game.id, alice],
          ),
        ),
      () => t.asUser(alice, (tx) => tx.query(`insert into public.games (white_player_id, black_player_id) values ($1, $2)`, [alice, bob])),
      () => t.asUser(alice, (tx) => tx.query(`delete from public.games where id = $1`, [game.id])),
    ];
    for (const attempt of attempts) {
      expect(await t.errorOf(attempt)).toMatch(/permission denied/);
    }
  });

  it('players cannot call the trusted move RPCs themselves', async () => {
    const sqls = [
      `select public.apply_move('${game.id}', '${bob}', 1, 'e7', 'e5', null, 'e5', '${AFTER_E5}', '', 'active', null, null)`,
      `select public.resign_game('${game.id}', '${bob}')`,
      `select public.handle_draw('${game.id}', '${bob}', 'offer')`,
      `select public.handle_rematch('${game.id}', '${bob}', 'request')`,
      `select public.check_rate_limit('${bob}', 'x', 1, 60)`,
    ];
    for (const sql of sqls) {
      expect(await t.errorOf(() => t.asUser(bob, (tx) => tx.query(sql)))).toMatch(/permission denied/);
    }
  });

  it('rate-limit counters are invisible to clients', async () => {
    expect(await t.errorOf(() => t.asUser(alice, (tx) => tx.query('select * from private.rate_limits')))).toMatch(
      /permission denied/,
    );
  });
});

describe('statistics', () => {
  it('get_my_stats() counts only the caller’s finished games', async () => {
    const solo = await t.createUser({ full_name: 'Stats' });
    const rival = await t.createUser({ full_name: 'Rival' });
    const g1 = await newGame(solo, rival);
    const g2 = await newGame(rival, solo);
    const g3 = await newGame(solo, rival);
    await newGame(solo, rival); // still active
    await t.asService((tx) => tx.query('select public.resign_game($1, $2)', [g1.id, rival])); // solo wins (white)
    await t.asService((tx) => tx.query('select public.resign_game($1, $2)', [g2.id, rival])); // solo wins (black)
    await t.asService((tx) => tx.query(`select public.handle_draw($1, $2, 'offer')`, [g3.id, solo]));
    await t.asService((tx) => tx.query(`select public.handle_draw($1, $2, 'accept')`, [g3.id, rival]));

    const res = await t.asUser(solo, (tx) => tx.query('select * from public.get_my_stats()'));
    expect(res.rows[0]).toEqual({ total: 3, wins: 2, losses: 0, draws: 1 });
  });
});

describe('rate limiting', () => {
  it('allows up to the limit within a window and then refuses', async () => {
    const results: boolean[] = [];
    for (let i = 0; i < 4; i += 1) {
      const res = await t.asService((tx) =>
        tx.query<{ ok: boolean }>(`select public.check_rate_limit($1, 'lookup', 3, 60) as ok`, [alice]),
      );
      results.push(res.rows[0].ok);
    }
    expect(results).toEqual([true, true, true, false]);
  });
});

describe('private Realtime channel authorisation', () => {
  let game: GameRow;
  beforeAll(async () => {
    game = await newGame();
  });

  const track = (user: string, topic: string, extension = 'presence') =>
    t.asUser(
      user,
      (tx) => tx.query(`insert into realtime.messages (topic, extension, payload) values ($1, $2, '{}')`, [topic, extension]),
      { topic },
    );
  const receive = (user: string, topic: string) =>
    t.asUser(user, (tx) => tx.query(`select * from realtime.messages where topic = $1`, [topic]), { topic });

  it('participants may track and receive presence on their game channel', async () => {
    await track(alice, `game:${game.id}`);
    await track(bob, `game:${game.id}`);
    const res = await receive(bob, `game:${game.id}`);
    expect(res.rows.length).toBeGreaterThanOrEqual(2);
  });

  it('outsiders cannot join or read the game channel', async () => {
    expect(await t.errorOf(() => track(mallory, `game:${game.id}`))).toMatch(/row-level security/);
    const res = await receive(mallory, `game:${game.id}`);
    expect(res.rows).toHaveLength(0);
  });

  it('personal user channels are restricted to their owner', async () => {
    await track(alice, `user:${alice}`);
    expect((await receive(alice, `user:${alice}`)).rows.length).toBeGreaterThanOrEqual(1);
    expect(await t.errorOf(() => track(bob, `user:${alice}`))).toMatch(/row-level security/);
    expect((await receive(bob, `user:${alice}`)).rows).toHaveLength(0);
    expect(await t.errorOf(() => track(alice, `user:${alice.toUpperCase()}`))).toMatch(/row-level security/);
  });

  it('anonymous clients cannot use private channels', async () => {
    const res = await t.asAnon((tx) => tx.query(`select * from realtime.messages`));
    expect(res.rows).toHaveLength(0);
  });

  it('rejects malformed topics and non-presence extensions', async () => {
    expect(await t.errorOf(() => track(alice, `game:${game.id}; drop table x`))).toMatch(/row-level security/);
    expect(await t.errorOf(() => track(alice, 'game:not-a-uuid'))).toMatch(/row-level security/);
    expect(await t.errorOf(() => track(alice, `game:${game.id}`, 'broadcast'))).toMatch(/row-level security/);
  });
});
