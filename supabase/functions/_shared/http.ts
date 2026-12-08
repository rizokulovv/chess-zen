/**
 * Common request pipeline for every Chess Zen Edge Function:
 *   CORS preflight → POST only → JWT verification → rate limit → JSON body
 *   → handler → uniform `{ ok, data | error }` response.
 */
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { HttpError } from './errors.ts';
import { authenticate, getAdminClient } from './supabase.ts';
import { knownErrorCode, ValidationError } from './validation.ts';
import { GameRuleError } from './game-logic.ts';

const MAX_BODY_BYTES = 8 * 1024;

const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  // Requests are authorised by bearer tokens (not cookies), so "*" is safe by default;
  // set ALLOWED_ORIGINS to restrict browsers to your own domains.
  const allowOrigin = allowedOrigins.length === 0 ? '*' : allowedOrigins.includes(origin) ? origin : allowedOrigins[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function respond(req: Request, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** Converts any thrown value to an HttpError without leaking internals. */
export function toHttpError(error: unknown, fnName: string): HttpError {
  if (error instanceof HttpError) return error;
  if (error instanceof ValidationError) return HttpError.fromCode(error.code);
  if (error instanceof GameRuleError) {
    if (error.code === 'corrupt_state') {
      console.error(`[${fnName}] corrupt game state:`, error.message);
      return new HttpError(500, 'internal_error');
    }
    return HttpError.fromCode(error.code);
  }
  const message = (error as { message?: string } | null)?.message;
  const code = knownErrorCode(message);
  if (code) return HttpError.fromCode(code);
  console.error(`[${fnName}] unexpected error:`, error);
  return new HttpError(500, 'internal_error');
}

export interface HandlerContext {
  req: Request;
  userId: string;
  admin: SupabaseClient;
  body: unknown;
}

export interface ServeOptions {
  name: string;
  rateLimit: { action: string; max: number; windowSeconds: number };
}

export async function enforceRateLimit(
  admin: SupabaseClient,
  userId: string,
  limit: ServeOptions['rateLimit'],
): Promise<void> {
  const { data, error } = await admin.rpc('check_rate_limit', {
    p_user_id: userId,
    p_action: limit.action,
    p_max: limit.max,
    p_window_seconds: limit.windowSeconds,
  });
  if (error) throw error;
  if (data !== true) throw new HttpError(429, 'rate_limited');
}

export function serve(options: ServeOptions, handler: (ctx: HandlerContext) => Promise<unknown>): void {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(req) });
    }
    try {
      if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed');

      const userId = await authenticate(req);
      const admin = getAdminClient();
      await enforceRateLimit(admin, userId, options.rateLimit);

      const raw = await req.text();
      if (raw.length > MAX_BODY_BYTES) throw new HttpError(413, 'payload_too_large');
      let body: unknown;
      try {
        body = raw ? JSON.parse(raw) : {};
      } catch {
        throw new HttpError(400, 'invalid_body');
      }

      const data = await handler({ req, userId, admin, body });
      return respond(req, 200, { ok: true, data });
    } catch (error) {
      const httpError = toHttpError(error, options.name);
      return respond(req, httpError.status, { ok: false, error: { code: httpError.code } });
    }
  });
}
