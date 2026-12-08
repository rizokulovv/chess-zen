import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from './harness';

let t: TestDb;

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.close();
});

interface ProfileRow {
  id: string;
  chess_id: string;
  username: string;
  avatar_url: string | null;
}

describe('profile initialisation', () => {
  it('creates a profile with a Chess ID, Google name and avatar when a user signs up', async () => {
    const uid = await t.createUser({
      full_name: 'Dilnoza Karimova',
      avatar_url: 'https://lh3.googleusercontent.com/a/abc',
      email: 'dilnoza@example.test',
    });
    const { rows } = await t.db.query<ProfileRow>('select * from public.profiles where id = $1', [uid]);
    expect(rows).toHaveLength(1);
    expect(rows[0].chess_id).toMatch(/^CH-\d{6}$/);
    expect(rows[0].username).toBe('Dilnoza Karimova');
    expect(rows[0].avatar_url).toBe('https://lh3.googleusercontent.com/a/abc');
  });

  it('never stores an e-mail address (no email column, name falls back safely)', async () => {
    const { rows: cols } = await t.db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'profiles'`,
    );
    expect(cols.map((c) => c.column_name)).not.toContain('email');

    const uid = await t.createUser({ email: 'secret@example.test' });
    const { rows } = await t.db.query<ProfileRow>('select * from public.profiles where id = $1', [uid]);
    expect(rows[0].username).toBe('O‘yinchi');
    expect(JSON.stringify(rows[0])).not.toContain('secret@example.test');
  });

  it('ignores non-https avatar URLs and truncates very long names', async () => {
    const uid = await t.createUser({ name: 'x'.repeat(80), picture: 'http://insecure.example/a.png' });
    const { rows } = await t.db.query<ProfileRow>('select * from public.profiles where id = $1', [uid]);
    expect(rows[0].avatar_url).toBeNull();
    expect(rows[0].username).toHaveLength(32);
  });

  it('ensure_profile() creates a missing profile once and is idempotent', async () => {
    await t.db.exec('alter table auth.users disable trigger on_auth_user_created');
    const uid = await t.createUser({ full_name: 'Late Comer' });
    await t.db.exec('alter table auth.users enable trigger on_auth_user_created');

    const first = await t.asUser(uid, (tx) => tx.query<ProfileRow>('select * from public.ensure_profile()'));
    const second = await t.asUser(uid, (tx) => tx.query<ProfileRow>('select * from public.ensure_profile()'));
    expect(first.rows[0].username).toBe('Late Comer');
    expect(second.rows[0].chess_id).toBe(first.rows[0].chess_id);
  });

  it('ensure_profile() is not callable anonymously', async () => {
    const err = await t.errorOf(() => t.asAnon((tx) => tx.query('select public.ensure_profile()')));
    expect(err).toMatch(/permission denied/);
  });
});

describe('Chess ID uniqueness', () => {
  it('generates unique IDs for many users', async () => {
    const ids = new Set<string>();
    for (let i = 0; i < 150; i += 1) {
      await t.createUser({ full_name: `Bulk ${i}` });
    }
    const { rows } = await t.db.query<{ chess_id: string }>('select chess_id from public.profiles');
    for (const row of rows) ids.add(row.chess_id);
    expect(ids.size).toBe(rows.length);
  });

  it('rejects a duplicate Chess ID at the database level', async () => {
    const a = await t.createUser({ full_name: 'Alpha' });
    const { rows } = await t.db.query<ProfileRow>('select * from public.profiles where id = $1', [a]);
    await t.db.exec('alter table auth.users disable trigger on_auth_user_created');
    const b = await t.createUser({ full_name: 'Beta' });
    await t.db.exec('alter table auth.users enable trigger on_auth_user_created');
    const err = await t.errorOf(() =>
      t.db.query(`insert into public.profiles (id, chess_id, username) values ($1, $2, 'Beta')`, [b, rows[0].chess_id]),
    );
    expect(err).toMatch(/profiles_chess_id_key/);
  });

  it('retries with a new candidate when the random ID collides', async () => {
    const existing = await t.createUser({ full_name: 'Holder' });
    await t.db.query(`update public.profiles set chess_id = chess_id where id = $1`, [existing]);
    const { rows: held } = await t.db.query<ProfileRow>('select * from public.profiles where id = $1', [existing]);

    const { rows: original } = await t.db.query<{ def: string }>(
      `select pg_get_functiondef('private.random_chess_id(integer)'::regprocedure) as def`,
    );
    // Force the generator to return the taken ID twice, then a fresh one.
    await t.db.exec(`
      create sequence if not exists public.test_collide_seq;
      create or replace function private.random_chess_id(p_digits integer default 6) returns text
      language sql volatile set search_path = '' as $f$
        select case when nextval('public.test_collide_seq') <= 2 then '${held[0].chess_id}' else 'CH-424242' end;
      $f$;
    `);
    try {
      const uid = await t.createUser({ full_name: 'Collider' });
      const { rows } = await t.db.query<ProfileRow>('select * from public.profiles where id = $1', [uid]);
      expect(rows[0].chess_id).toBe('CH-424242');
    } finally {
      await t.db.exec(original[0].def);
    }
  });
});

describe('profile security (RLS + column privileges)', () => {
  let alice: string;
  let bob: string;

  beforeAll(async () => {
    alice = await t.createUser({ full_name: 'Alice' });
    bob = await t.createUser({ full_name: 'Bob' });
  });

  it('lets a user rename themselves', async () => {
    await t.asUser(alice, (tx) => tx.query(`update public.profiles set username = '  Alice Zen  ' where id = $1`, [alice]));
    const { rows } = await t.db.query<ProfileRow>('select * from public.profiles where id = $1', [alice]);
    expect(rows[0].username).toBe('Alice Zen');
  });

  it('enforces the username length rule', async () => {
    const err = await t.errorOf(() =>
      t.asUser(alice, (tx) => tx.query(`update public.profiles set username = 'A' where id = $1`, [alice])),
    );
    expect(err).toMatch(/profiles_username_length/);
  });

  it('does not allow changing the Chess ID through a regular update', async () => {
    const err = await t.errorOf(() =>
      t.asUser(alice, (tx) => tx.query(`update public.profiles set chess_id = 'CH-000001' where id = $1`, [alice])),
    );
    expect(err).toMatch(/permission denied/);
  });

  it('does not allow changing the Chess ID even with the service role', async () => {
    const err = await t.errorOf(() =>
      t.asService((tx) => tx.query(`update public.profiles set chess_id = 'CH-000001' where id = $1`, [alice])),
    );
    expect(err).toMatch(/chess_id_immutable/);
  });

  it('does not allow users to set an arbitrary avatar URL', async () => {
    const err = await t.errorOf(() =>
      t.asUser(alice, (tx) =>
        tx.query(`update public.profiles set avatar_url = 'https://evil.example/x.png' where id = $1`, [alice]),
      ),
    );
    expect(err).toMatch(/permission denied/);
  });

  it("cannot rename another player's profile (impersonation)", async () => {
    const res = await t.asUser(alice, (tx) =>
      tx.query(`update public.profiles set username = 'Hacked' where id = $1`, [bob]),
    );
    expect(res.affectedRows).toBe(0);
    const { rows } = await t.db.query<ProfileRow>('select * from public.profiles where id = $1', [bob]);
    expect(rows[0].username).toBe('Bob');
  });

  it('cannot insert or delete profiles directly', async () => {
    const insertErr = await t.errorOf(() =>
      t.asUser(alice, (tx) =>
        tx.query(`insert into public.profiles (id, chess_id, username) values (gen_random_uuid(), 'CH-123123', 'Fake')`),
      ),
    );
    expect(insertErr).toMatch(/permission denied/);
    const deleteErr = await t.errorOf(() =>
      t.asUser(alice, (tx) => tx.query(`delete from public.profiles where id = $1`, [alice])),
    );
    expect(deleteErr).toMatch(/permission denied/);
  });

  it('hides unrelated profiles and everything from anonymous visitors', async () => {
    const visible = await t.asUser(alice, (tx) => tx.query<ProfileRow>('select * from public.profiles'));
    expect(visible.rows.map((r) => r.id)).toEqual([alice]);

    const anonErr = await t.errorOf(() => t.asAnon((tx) => tx.query('select * from public.profiles')));
    expect(anonErr).toMatch(/permission denied/);
  });

  it('reveals a profile once the two players share an invitation', async () => {
    await t.asService((tx) => tx.query('select public.create_invitation($1, $2)', [alice, bob]));
    const visible = await t.asUser(bob, (tx) =>
      tx.query<ProfileRow>('select id, username from public.profiles order by username'),
    );
    expect(visible.rows.map((r) => r.id).sort()).toEqual([alice, bob].sort());
  });
});
