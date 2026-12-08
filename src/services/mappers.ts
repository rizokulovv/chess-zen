import type {
  Color,
  GameResult,
  GameStatus,
  Invitation,
  InvitationStatus,
  OnlineGame,
  PlayerSummary,
  Profile,
  Termination,
} from '@/types/domain';

/** Raw rows as returned by PostgREST / Realtime (snake_case). */
export interface ProfileRow {
  id: string;
  chess_id: string;
  username: string;
  avatar_url: string | null;
  created_at: string;
}

export type PlayerRow = Pick<ProfileRow, 'id' | 'chess_id' | 'username' | 'avatar_url'>;

export interface GameRow {
  id: string;
  white_player_id: string;
  black_player_id: string;
  status: GameStatus;
  fen: string;
  pgn: string;
  current_turn: Color;
  result: GameResult | null;
  termination: Termination | null;
  revision: number;
  ply_count: number;
  last_move_from: string | null;
  last_move_to: string | null;
  last_move_san: string | null;
  draw_offered_by: string | null;
  rematch_requested_by: string | null;
  rematch_game_id: string | null;
  previous_game_id: string | null;
  created_at: string;
  updated_at: string;
  ended_at: string | null;
  white?: PlayerRow | null;
  black?: PlayerRow | null;
}

export interface InvitationRow {
  id: string;
  sender_id: string;
  recipient_id: string;
  status: InvitationStatus;
  game_id: string | null;
  expires_at: string;
  created_at: string;
  sender?: PlayerRow | null;
  recipient?: PlayerRow | null;
}

/** Column list for embedding a player's public fields (never email). */
export const PLAYER_COLUMNS = 'id, chess_id, username, avatar_url';

export const GAME_SELECT = `*, white:profiles!games_white_player_id_fkey(${PLAYER_COLUMNS}), black:profiles!games_black_player_id_fkey(${PLAYER_COLUMNS})`;

export const INVITATION_SELECT = `*, sender:profiles!game_invitations_sender_id_fkey(${PLAYER_COLUMNS}), recipient:profiles!game_invitations_recipient_id_fkey(${PLAYER_COLUMNS})`;

export function mapProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    chessId: row.chess_id,
    username: row.username,
    avatarUrl: row.avatar_url,
    createdAt: row.created_at,
  };
}

export function mapPlayer(row: PlayerRow | null | undefined): PlayerSummary | null {
  if (!row) return null;
  return { id: row.id, chessId: row.chess_id, username: row.username, avatarUrl: row.avatar_url };
}

/**
 * Maps a game row. Rows from Edge Functions / Realtime have no embedded players,
 * so previously known player summaries can be passed in to keep them.
 */
export function mapGame(row: GameRow, known?: { white: PlayerSummary | null; black: PlayerSummary | null }): OnlineGame {
  return {
    id: row.id,
    whitePlayerId: row.white_player_id,
    blackPlayerId: row.black_player_id,
    status: row.status,
    fen: row.fen,
    pgn: row.pgn ?? '',
    currentTurn: row.current_turn,
    result: row.result,
    termination: row.termination,
    revision: row.revision,
    plyCount: row.ply_count,
    lastMoveFrom: row.last_move_from,
    lastMoveTo: row.last_move_to,
    lastMoveSan: row.last_move_san,
    drawOfferedBy: row.draw_offered_by,
    rematchRequestedBy: row.rematch_requested_by,
    rematchGameId: row.rematch_game_id,
    previousGameId: row.previous_game_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    endedAt: row.ended_at,
    white: row.white !== undefined ? mapPlayer(row.white) : (known?.white ?? null),
    black: row.black !== undefined ? mapPlayer(row.black) : (known?.black ?? null),
  };
}

export function mapInvitation(
  row: InvitationRow,
  known?: { sender?: PlayerSummary | null; recipient?: PlayerSummary | null },
): Invitation {
  return {
    id: row.id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    status: row.status,
    gameId: row.game_id,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    sender: row.sender !== undefined ? mapPlayer(row.sender) : (known?.sender ?? null),
    recipient: row.recipient !== undefined ? mapPlayer(row.recipient) : (known?.recipient ?? null),
  };
}

/** The colour `userId` plays in `game`, or null for non-participants. */
export function colorOf(game: Pick<OnlineGame, 'whitePlayerId' | 'blackPlayerId'>, userId: string | null | undefined): Color | null {
  if (!userId) return null;
  if (game.whitePlayerId === userId) return 'w';
  if (game.blackPlayerId === userId) return 'b';
  return null;
}
