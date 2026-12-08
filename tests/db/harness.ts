/**
 * In-process Postgres (PGlite) harness that applies the real migrations on top
 * of a Supabase-like stub, then lets tests act as `anon`, `authenticated`
 * (with a specific JWT `sub`) or `service_role` — exactly the roles PostgREST,
 * Realtime and Edge Functions use in production.
 */
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', '..');
const migrationsDir = join(root, 'supabase', 'migrations');

export type Tx = Transaction;

export interface TestDb {
  db: PGlite;
  /** Inserts an auth user (as Supabase Auth would) — the trigger creates the profile. */
  createUser(meta?: Record<string, unknown>): Promise<string>;
  asUser<T>(userId: string, fn: (tx: Tx) => Promise<T>, opts?: { topic?: string }): Promise<T>;
  asAnon<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  asService<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  /** Runs `fn` as the given role and returns the error message it raised (or null). */
  errorOf(fn: () => Promise<unknown>): Promise<string | null>;
  close(): Promise<void>;
}

let userCounter = 0;

export async function createTestDb(): Promise<TestDb> {
  const db = new PGlite();
  await db.exec(readFileSync(join(import.meta.dirname, 'supabase-stub.sql'), 'utf8'));

  const files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    try {
      await db.exec(readFileSync(join(migrationsDir, file), 'utf8'));
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`, { cause: error });
    }
  }

  async function withRole<T>(
    role: 'anon' | 'authenticated' | 'service_role',
    claims: Record<string, unknown>,
    fn: (tx: Tx) => Promise<T>,
    topic?: string,
  ): Promise<T> {
    return db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
      if (topic) await tx.query(`select set_config('realtime.topic', $1, true)`, [topic]);
      await tx.exec(`set local role ${role}`);
      return fn(tx);
    });
  }

  return {
    db,
    async createUser(meta = {}) {
      userCounter += 1;
      const res = await db.query<{ id: string }>(
        `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
        [`player${userCounter}@example.test`, JSON.stringify(meta)],
      );
      return res.rows[0].id;
    },
    asUser(userId, fn, opts) {
      return withRole('authenticated', { sub: userId, role: 'authenticated' }, fn, opts?.topic);
    },
    asAnon(fn) {
      return withRole('anon', { role: 'anon' }, fn);
    },
    asService(fn) {
      return withRole('service_role', { role: 'service_role' }, fn);
    },
    async errorOf(fn) {
      try {
        await fn();
        return null;
      } catch (error) {
        return (error as Error).message;
      }
    },
    close: () => db.close(),
  };
}
