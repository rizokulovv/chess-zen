/**
 * Pure request validation shared by all Edge Functions.
 * No Deno APIs here so the module is unit-tested under Node (tests/unit).
 */

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SQUARE_RE = /^[a-h][1-8]$/;
export const CHESS_ID_RE = /^CH-\d{6,9}$/;
export const PROMOTION_PIECES = ['q', 'r', 'b', 'n'] as const;
export type PromotionPiece = (typeof PROMOTION_PIECES)[number];

export class ValidationError extends Error {
  readonly code: string;
  constructor(code: string, message = code) {
    super(message);
    this.name = 'ValidationError';
    this.code = code;
  }
}

function asObject(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new ValidationError('invalid_body');
  }
  return body as Record<string, unknown>;
}

function uuidField(obj: Record<string, unknown>, key: string): string {
  const value = obj[key];
  if (typeof value !== 'string' || !UUID_RE.test(value)) {
    throw new ValidationError('invalid_input', `${key} must be a UUID`);
  }
  return value.toLowerCase();
}

function enumField<T extends string>(obj: Record<string, unknown>, key: string, allowed: readonly T[]): T {
  const value = obj[key];
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    throw new ValidationError('invalid_action', `${key} must be one of ${allowed.join(', ')}`);
  }
  return value as T;
}

/**
 * Accepts "CH-739281", "ch-739281", "CH 739281", "739281" and returns the canonical
 * "CH-739281", or null when the input cannot be a Chess ID.
 */
export function normalizeChessId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const compact = raw.trim().toUpperCase().replace(/[\s_–—-]+/g, '');
  const digits = compact.startsWith('CH') ? compact.slice(2) : compact;
  if (!/^\d{6,9}$/.test(digits)) return null;
  return `CH-${digits}`;
}

export function parseLookupBody(body: unknown): { chessId: string } {
  const obj = asObject(body);
  const chessId = normalizeChessId(obj.chessId);
  if (!chessId) throw new ValidationError('invalid_chess_id');
  return { chessId };
}

export function parseSendInvitationBody(body: unknown): { recipientChessId: string } {
  const obj = asObject(body);
  const recipientChessId = normalizeChessId(obj.recipientChessId);
  if (!recipientChessId) throw new ValidationError('invalid_chess_id');
  return { recipientChessId };
}

export const INVITATION_ACTIONS = ['accept', 'decline', 'cancel'] as const;
export type InvitationAction = (typeof INVITATION_ACTIONS)[number];

export function parseRespondInvitationBody(body: unknown): { invitationId: string; action: InvitationAction } {
  const obj = asObject(body);
  return { invitationId: uuidField(obj, 'invitationId'), action: enumField(obj, 'action', INVITATION_ACTIONS) };
}

export interface SubmitMoveInput {
  gameId: string;
  from: string;
  to: string;
  promotion: PromotionPiece | null;
  expectedPly: number | null;
}

export function parseSubmitMoveBody(body: unknown): SubmitMoveInput {
  const obj = asObject(body);
  const gameId = uuidField(obj, 'gameId');
  const from = obj.from;
  const to = obj.to;
  if (typeof from !== 'string' || !SQUARE_RE.test(from) || typeof to !== 'string' || !SQUARE_RE.test(to)) {
    throw new ValidationError('invalid_square');
  }
  if (from === to) throw new ValidationError('invalid_square');

  let promotion: PromotionPiece | null = null;
  if (obj.promotion !== undefined && obj.promotion !== null) {
    if (typeof obj.promotion !== 'string' || !(PROMOTION_PIECES as readonly string[]).includes(obj.promotion)) {
      throw new ValidationError('invalid_promotion');
    }
    promotion = obj.promotion as PromotionPiece;
  }

  let expectedPly: number | null = null;
  if (obj.expectedPly !== undefined && obj.expectedPly !== null) {
    if (typeof obj.expectedPly !== 'number' || !Number.isInteger(obj.expectedPly) || obj.expectedPly < 0 || obj.expectedPly > 2000) {
      throw new ValidationError('invalid_input', 'expectedPly must be a non-negative integer');
    }
    expectedPly = obj.expectedPly;
  }
  return { gameId, from, to, promotion, expectedPly };
}

export function parseGameIdBody(body: unknown): { gameId: string } {
  return { gameId: uuidField(asObject(body), 'gameId') };
}

export const DRAW_ACTIONS = ['offer', 'accept', 'decline', 'cancel'] as const;
export type DrawAction = (typeof DRAW_ACTIONS)[number];
export const REMATCH_ACTIONS = ['request', 'accept', 'decline', 'cancel'] as const;
export type RematchAction = (typeof REMATCH_ACTIONS)[number];

export function parseDrawBody(body: unknown): { gameId: string; action: DrawAction } {
  const obj = asObject(body);
  return { gameId: uuidField(obj, 'gameId'), action: enumField(obj, 'action', DRAW_ACTIONS) };
}

export function parseRematchBody(body: unknown): { gameId: string; action: RematchAction } {
  const obj = asObject(body);
  return { gameId: uuidField(obj, 'gameId'), action: enumField(obj, 'action', REMATCH_ACTIONS) };
}

/**
 * Maps machine-readable errors (raised by SQL functions or thrown by the
 * Edge Functions themselves) to HTTP status codes.
 */
export const ERROR_STATUS: Record<string, number> = {
  invalid_body: 400,
  invalid_input: 400,
  invalid_action: 400,
  invalid_chess_id: 400,
  invalid_square: 400,
  invalid_promotion: 400,
  cannot_invite_self: 400,
  sender_profile_missing: 400,
  unauthorized: 401,
  not_participant: 403,
  not_invitation_recipient: 403,
  not_invitation_sender: 403,
  player_not_found: 404,
  recipient_not_found: 404,
  invitation_not_found: 404,
  game_not_found: 404,
  method_not_allowed: 405,
  not_your_turn: 409,
  game_not_active: 409,
  game_still_active: 409,
  revision_conflict: 409,
  stale_state: 409,
  duplicate_invitation: 409,
  invitation_not_pending: 409,
  too_many_pending_invitations: 409,
  draw_already_offered: 409,
  no_draw_offer: 409,
  rematch_already_requested: 409,
  rematch_already_created: 409,
  no_rematch_request: 409,
  invitation_expired: 410,
  payload_too_large: 413,
  illegal_move: 422,
  promotion_required: 422,
  rate_limited: 429,
};

/** Extracts a known error code from a Postgres/PostgREST error message. */
export function knownErrorCode(message: string | undefined | null): string | null {
  if (!message) return null;
  const code = message.trim();
  return Object.prototype.hasOwnProperty.call(ERROR_STATUS, code) ? code : null;
}
