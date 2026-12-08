/**
 * Server-side Supabase access for Edge Functions.
 *
 * Keys come ONLY from the Edge Function environment (never from the request):
 *   - SUPABASE_SECRET_KEYS  — JSON map injected by Supabase (new API keys), uses "default"
 *   - SUPABASE_SERVICE_ROLE_KEY — legacy key, used as a fallback
 *   - SUPABASE_SECRET_KEY   — optional explicit override set via `supabase secrets set`
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { HttpError } from './errors.ts';

function readSecretKey(): string {
  const explicit = Deno.env.get('SUPABASE_SECRET_KEY');
  if (explicit) return explicit;

  const map = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (map) {
    try {
      const parsed = JSON.parse(map) as Record<string, string>;
      if (parsed.default) return parsed.default;
      const first = Object.values(parsed)[0];
      if (first) return first;
    } catch {
      // fall through to the legacy key
    }
  }

  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  throw new Error('No Supabase secret key is configured for Edge Functions');
}

let adminClient: SupabaseClient | null = null;

/** Service-role client. Bypasses RLS — use only after authorising the caller. */
export function getAdminClient(): SupabaseClient {
  if (adminClient) return adminClient;
  const url = Deno.env.get('SUPABASE_URL');
  if (!url) throw new Error('SUPABASE_URL is not set');
  adminClient = createClient(url, readSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { 'X-Client-Info': 'chess-zen-edge' } },
  });
  return adminClient;
}

/**
 * Verifies the caller's Supabase access token and returns their user id.
 * `getClaims()` verifies the JWT signature (JWKS for asymmetric keys, falling back to
 * the Auth server for legacy symmetric keys) and rejects expired tokens.
 */
export async function authenticate(req: Request): Promise<string> {
  const header = req.headers.get('Authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw new HttpError(401, 'unauthorized');

  const token = match[1].trim();
  // Publishable / secret API keys are not user JWTs.
  if (token.startsWith('sb_')) throw new HttpError(401, 'unauthorized');

  const { data, error } = await getAdminClient().auth.getClaims(token);
  const claims = data?.claims as { sub?: string; role?: string; is_anonymous?: boolean } | undefined;
  if (error || !claims?.sub || claims.role !== 'authenticated' || claims.is_anonymous) {
    throw new HttpError(401, 'unauthorized');
  }
  return claims.sub;
}
