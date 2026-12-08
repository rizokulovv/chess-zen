// POST { invitationId, action: 'accept' | 'decline' | 'cancel' } → { outcome, invitation, gameId }
// Only the recipient may accept/decline; only the sender may cancel (enforced in SQL).
// Accepting atomically creates the game room with random colours.
import { serve } from '../_shared/http.ts';
import { HttpError } from '../_shared/errors.ts';
import { parseRespondInvitationBody } from '../_shared/validation.ts';

interface RespondResult {
  outcome: 'accepted' | 'declined' | 'cancelled' | 'expired';
  invitation: Record<string, unknown>;
  game?: { id: string };
}

serve(
  { name: 'respond-invitation', rateLimit: { action: 'respond-invitation', max: 30, windowSeconds: 60 } },
  async ({ userId, admin, body }) => {
    const { invitationId, action } = parseRespondInvitationBody(body);
    const { data, error } = await admin.rpc('respond_to_invitation', {
      p_invitation_id: invitationId,
      p_user_id: userId,
      p_action: action,
    });
    if (error) throw error;

    const result = data as RespondResult;
    if (result.outcome === 'expired') throw new HttpError(410, 'invitation_expired');
    return { outcome: result.outcome, invitation: result.invitation, gameId: result.game?.id ?? null };
  },
);
