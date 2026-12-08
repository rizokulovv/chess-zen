import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js';
import { requireSupabase } from '@/lib/supabase/client';
import type { PromotionPiece, PublicPlayer } from '@/types/domain';
import type { GameRow, InvitationRow } from './mappers';

/** Error returned by an Edge Function (`{ ok: false, error: { code } }`) or by the network. */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status: number) {
    super(code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

interface Envelope<T> {
  ok: boolean;
  data?: T;
  error?: { code?: string };
}

async function readErrorCode(response: unknown): Promise<string | null> {
  if (!(response instanceof Response)) return null;
  try {
    const body = (await response.clone().json()) as Envelope<unknown>;
    return typeof body?.error?.code === 'string' ? body.error.code : null;
  } catch {
    return null;
  }
}

/**
 * Invokes an Edge Function with the signed-in user's access token (attached
 * automatically by supabase-js) and unwraps the `{ ok, data }` envelope.
 */
export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const client = requireSupabase();
  const { data, error } = await client.functions.invoke<Envelope<T>>(name, { body });

  if (error) {
    if (error instanceof FunctionsHttpError) {
      const response = error.context as Response;
      const code = (await readErrorCode(response)) ?? 'internal_error';
      throw new ApiError(code, response.status ?? 500);
    }
    if (error instanceof FunctionsFetchError || error instanceof FunctionsRelayError) {
      throw new ApiError('network_error', 0);
    }
    throw new ApiError('internal_error', 500);
  }
  if (!data || !data.ok || data.data === undefined) {
    throw new ApiError(data?.error?.code ?? 'internal_error', 500);
  }
  return data.data;
}

export type InvitationAction = 'accept' | 'decline' | 'cancel';
export type DrawAction = 'offer' | 'accept' | 'decline' | 'cancel';
export type RematchAction = 'request' | 'accept' | 'decline' | 'cancel';

export const api = {
  lookupPlayer: (chessId: string) => callFunction<{ player: PublicPlayer }>('lookup-player', { chessId }),

  sendInvitation: (recipientChessId: string) =>
    callFunction<{ invitation: InvitationRow }>('send-invitation', { recipientChessId }),

  respondToInvitation: (invitationId: string, action: InvitationAction) =>
    callFunction<{ outcome: string; invitation: InvitationRow; gameId: string | null }>('respond-invitation', {
      invitationId,
      action,
    }),

  submitMove: (move: { gameId: string; from: string; to: string; promotion?: PromotionPiece | null; expectedPly: number }) =>
    callFunction<{ game: GameRow }>('submit-move', {
      gameId: move.gameId,
      from: move.from,
      to: move.to,
      promotion: move.promotion ?? null,
      expectedPly: move.expectedPly,
    }),

  resign: (gameId: string) => callFunction<{ game: GameRow }>('resign-game', { gameId }),

  draw: (gameId: string, action: DrawAction) => callFunction<{ game: GameRow }>('draw-offer', { gameId, action }),

  rematch: (gameId: string, action: RematchAction) =>
    callFunction<{ game: GameRow; newGameId: string | null }>('rematch', { gameId, action }),
};

export function errorCodeOf(error: unknown): string {
  if (error instanceof ApiError) return error.code;
  if (error instanceof TypeError) return 'network_error';
  return 'internal_error';
}
