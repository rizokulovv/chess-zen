// POST { recipientChessId } → { invitation }
// Creates a pending invitation (expires after ~2 minutes). The recipient is
// notified through Realtime Postgres Changes on game_invitations (RLS-filtered).
import { serve } from '../_shared/http.ts';
import { HttpError } from '../_shared/errors.ts';
import { parseSendInvitationBody } from '../_shared/validation.ts';

serve(
  { name: 'send-invitation', rateLimit: { action: 'send-invitation', max: 10, windowSeconds: 60 } },
  async ({ userId, admin, body }) => {
    const { recipientChessId } = parseSendInvitationBody(body);

    const { data: recipient, error: lookupError } = await admin
      .from('profiles')
      .select('id')
      .eq('chess_id', recipientChessId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!recipient) throw new HttpError(404, 'player_not_found');
    if (recipient.id === userId) throw new HttpError(400, 'cannot_invite_self');

    const { data, error } = await admin.rpc('create_invitation', {
      p_sender_id: userId,
      p_recipient_id: recipient.id,
    });
    if (error) throw error;
    return { invitation: data };
  },
);
