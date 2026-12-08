import { messages, type Messages } from '@/i18n';
import { errorCodeOf } from './functions';

/**
 * Turns a server error code into a user-facing message. Codes come from
 * supabase/functions/_shared/validation.ts (ERROR_STATUS) and the SQL RPCs.
 */
export function messageForCode(code: string, t: Messages = messages): string {
  switch (code) {
    case 'network_error':
      return t.common.networkError;
    case 'rate_limited':
      return t.common.rateLimited;
    case 'unauthorized':
      return t.common.unauthorized;
    case 'player_not_found':
    case 'recipient_not_found':
      return t.online.notFound;
    case 'invalid_chess_id':
      return t.online.invalidId;
    case 'cannot_invite_self':
      return t.online.cannotInviteSelf;
    case 'duplicate_invitation':
      return t.online.duplicate;
    case 'too_many_pending_invitations':
      return t.common.rateLimited;
    case 'invitation_expired':
      return t.online.expired;
    case 'invitation_not_pending':
    case 'not_invitation_recipient':
    case 'not_invitation_sender':
      return t.online.invitationAlreadyHandled;
    case 'game_not_found':
    case 'not_participant':
      return t.online.gameNotFound;
    case 'not_your_turn':
      return t.online.notYourTurn;
    case 'game_not_active':
      return t.online.gameEnded;
    case 'stale_state':
    case 'revision_conflict':
      return t.online.stateUpdated;
    case 'illegal_move':
    case 'promotion_required':
    case 'invalid_square':
    case 'invalid_promotion':
      return t.game.illegalMove;
    default:
      return t.common.somethingWrongBody;
  }
}

export function messageForError(error: unknown, t: Messages = messages): string {
  return messageForCode(errorCodeOf(error), t);
}
