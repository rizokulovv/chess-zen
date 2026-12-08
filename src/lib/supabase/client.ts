import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

/** False when the env vars are missing — online features are then disabled gracefully. */
export const isSupabaseConfigured = Boolean(url && publishableKey);

/**
 * Browser client. Uses ONLY the publishable key (safe to ship); every privileged
 * operation goes through Edge Functions that hold the secret key server-side.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url as string, publishableKey as string, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'chesszen-auth',
      },
      realtime: {
        params: { eventsPerSecond: 10 },
      },
    })
  : null;

export class SupabaseNotConfiguredError extends Error {
  constructor() {
    super('Supabase is not configured');
    this.name = 'SupabaseNotConfiguredError';
  }
}

export function requireSupabase(): SupabaseClient {
  if (!supabase) throw new SupabaseNotConfiguredError();
  return supabase;
}
