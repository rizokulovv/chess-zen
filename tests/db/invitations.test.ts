import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from './harness';

let t: TestDb;
let alice: string;
let bob: string;
let carol: string;

interface InvitationRow {
  id: string;
  sender_id: string;
  recipient_id: string;
  status: string;
  game_id: string | null;
  expires_at: string;
  created_at: string;
}

beforeAll(async () => {
  t = await createTestDb();
  alice = await t.createUser({ full_name: 'Alice' });
  bob = await t.createUser({ full_name: 'Bob' });
  carol = await t.createUser({ full_name: 'Carol' });
});
afterAll(async () => {
  await t.close();
});

async function invite(sender: string, recipient: string): Promise<InvitationRow> {
  const res = await t.asService((tx) =>
    tx.query<InvitationRow>('select * from public.create_invitation($1, $2)', [sender, recipient]),
  );
  return res.rows[0];
}

async function respond(invitationId: string, userId: string, action: string) {
  const res = await t.asService((tx) =>
    tx.query<{ result: { outcome: string; invitation: InvitationRow; game?: Record<string, unknown> } }>(
      'select public.respond_to_invitation($1, $2, $3) as result',
      [invitationId, userId, action],
    ),
  );
  return res.rows[0].result;
}

async function clearPending() {
  await t.db.exec(`update public.game_invitations set status = 'cancelled' where status = 'pending'`);
}

describe('invitation creation', () => {
  it('creates a pending invitation that expires in about two minutes', async () => {
    const inv = await invite(alice, bob);
    expect(inv.status).toBe('pending');
    const ttl = (new Date(inv.expires_at).getTime() - new Date(inv.created_at).getTime()) / 1000;
    expect(ttl).toBeGreaterThanOrEqual(119);
    expect(ttl).toBeLessThanOrEqual(121);
  });

  it('prevents duplicate pending invitations to the same player', async () => {
    const err = await t.errorOf(() => invite(alice, bob));
    expect(err).toBe('duplicate_invitation');
  });

  it('prevents inviting yourself', async () => {
    expect(await t.errorOf(() => invite(alice, alice))).toBe('cannot_invite_self');
  });

  it('rejects unknown recipients', async () => {
    expect(await t.errorOf(() => invite(alice, '00000000-0000-4000-8000-000000000000'))).toBe('recipient_not_found');
  });

  it('caps the number of simultaneous outgoing invitations', async () => {
    await clearPending();
    const others: string[] = [];
    for (let i = 0; i < 6; i += 1) others.push(await t.createUser({ full_name: `Friend ${i}` }));
    for (let i = 0; i < 5; i += 1) await invite(carol, others[i]);
    expect(await t.errorOf(() => invite(carol, others[5]))).toBe('too_many_pending_invitations');
    await clearPending();
  });
});

describe('responding to invitations', () => {
  it('only lets the recipient accept', async () => {
    const inv = await invite(alice, bob);
    expect(await t.errorOf(() => respond(inv.id, alice, 'accept'))).toBe('not_invitation_recipient');
    expect(await t.errorOf(() => respond(inv.id, carol, 'accept'))).toBe('not_invitation_recipient');
    await clearPending();
  });

  it('accepting creates an active game with random colours and the starting position', async () => {
    const inv = await invite(alice, bob);
    const result = await respond(inv.id, bob, 'accept');
    expect(result.outcome).toBe('accepted');
    expect(result.invitation.status).toBe('accepted');
    const game = result.game as Record<string, unknown>;
    expect(result.invitation.game_id).toBe(game.id);
    expect([game.white_player_id, game.black_player_id].sort()).toEqual([alice, bob].sort());
    expect(game.status).toBe('active');
    expect(game.fen).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(game.current_turn).toBe('w');
    expect(game.revision).toBe(0);
  });

  it('an invitation cannot be answered twice', async () => {
    const inv = await invite(alice, bob);
    await respond(inv.id, bob, 'accept');
    expect(await t.errorOf(() => respond(inv.id, bob, 'accept'))).toBe('invitation_not_pending');
    expect(await t.errorOf(() => respond(inv.id, bob, 'decline'))).toBe('invitation_not_pending');
  });

  it('declining marks the invitation and creates no game', async () => {
    const inv = await invite(alice, bob);
    const result = await respond(inv.id, bob, 'decline');
    expect(result.outcome).toBe('declined');
    expect(result.invitation.status).toBe('declined');
    expect(result.invitation.game_id).toBeNull();
  });

  it('only the sender can cancel', async () => {
    const inv = await invite(alice, bob);
    expect(await t.errorOf(() => respond(inv.id, bob, 'cancel'))).toBe('not_invitation_sender');
    const result = await respond(inv.id, alice, 'cancel');
    expect(result.invitation.status).toBe('cancelled');
  });

  it('rejects unknown actions', async () => {
    const inv = await invite(alice, bob);
    expect(await t.errorOf(() => respond(inv.id, bob, 'steal'))).toBe('invalid_action');
    await clearPending();
  });
});

describe('invitation expiration', () => {
  async function backdate(id: string) {
    await t.db.query(
      `update public.game_invitations
          set created_at = now() - interval '5 minutes', expires_at = now() - interval '3 minutes'
        where id = $1`,
      [id],
    );
  }

  it('an expired invitation cannot be accepted and is marked expired', async () => {
    const inv = await invite(alice, bob);
    await backdate(inv.id);
    const result = await respond(inv.id, bob, 'accept');
    expect(result.outcome).toBe('expired');
    expect(result.invitation.status).toBe('expired');
    expect(result.invitation.game_id).toBeNull();
  });

  it('a stale pending invitation no longer blocks a new one', async () => {
    const inv = await invite(alice, carol);
    await backdate(inv.id);
    const fresh = await invite(alice, carol);
    expect(fresh.status).toBe('pending');
    const { rows } = await t.db.query<InvitationRow>('select * from public.game_invitations where id = $1', [inv.id]);
    expect(rows[0].status).toBe('expired');
    await clearPending();
  });

  it('expire_stale_invitations() sweeps all overdue invitations', async () => {
    const inv = await invite(bob, carol);
    await backdate(inv.id);
    const res = await t.asService((tx) => tx.query<{ n: number }>('select public.expire_stale_invitations() as n'));
    expect(res.rows[0].n).toBeGreaterThanOrEqual(1);
  });
});

describe('invitation security', () => {
  it('players only see invitations that involve them', async () => {
    const inv = await invite(alice, bob);
    const asAlice = await t.asUser(alice, (tx) => tx.query<InvitationRow>('select * from public.game_invitations'));
    const asCarol = await t.asUser(carol, (tx) =>
      tx.query<InvitationRow>('select * from public.game_invitations where id = $1', [inv.id]),
    );
    expect(asAlice.rows.every((r) => r.sender_id === alice || r.recipient_id === alice)).toBe(true);
    expect(asAlice.rows.some((r) => r.id === inv.id)).toBe(true);
    expect(asCarol.rows).toHaveLength(0);
    await clearPending();
  });

  it('clients cannot create, accept or forge invitations directly', async () => {
    const insertErr = await t.errorOf(() =>
      t.asUser(alice, (tx) =>
        tx.query(`insert into public.game_invitations (sender_id, recipient_id) values ($1, $2)`, [bob, carol]),
      ),
    );
    expect(insertErr).toMatch(/permission denied/);

    const inv = await invite(alice, bob);
    const updateErr = await t.errorOf(() =>
      t.asUser(alice, (tx) => tx.query(`update public.game_invitations set status = 'accepted' where id = $1`, [inv.id])),
    );
    expect(updateErr).toMatch(/permission denied/);
  });

  it('server-only RPCs are not executable by authenticated or anonymous clients', async () => {
    const rpcs = [
      [`select public.create_invitation($1, $2)`, [alice, carol]],
      [`select public.respond_to_invitation(gen_random_uuid(), $1, 'accept')`, [alice]],
      [`select public.expire_stale_invitations()`, []],
    ] as const;
    for (const [sql, params] of rpcs) {
      const userErr = await t.errorOf(() => t.asUser(alice, (tx) => tx.query(sql, [...params])));
      const anonErr = await t.errorOf(() => t.asAnon((tx) => tx.query(sql, [...params])));
      expect(userErr).toMatch(/permission denied/);
      expect(anonErr).toMatch(/permission denied/);
    }
  });
});
