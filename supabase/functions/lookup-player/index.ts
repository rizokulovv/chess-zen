// POST { chessId } → { player: { chessId, username, avatarUrl, isSelf } }
// Exact-match lookup by Chess ID. Returns public fields only (never e-mail).
import { serve } from '../_shared/http.ts';
import { HttpError } from '../_shared/errors.ts';
import { parseLookupBody } from '../_shared/validation.ts';

serve(
  { name: 'lookup-player', rateLimit: { action: 'lookup-player', max: 30, windowSeconds: 60 } },
  async ({ userId, admin, body }) => {
    const { chessId } = parseLookupBody(body);
    const { data, error } = await admin
      .from('profiles')
      .select('id, chess_id, username, avatar_url')
      .eq('chess_id', chessId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new HttpError(404, 'player_not_found');

    return {
      player: {
        chessId: data.chess_id as string,
        username: data.username as string,
        avatarUrl: (data.avatar_url as string | null) ?? null,
        isSelf: data.id === userId,
      },
    };
  },
);
