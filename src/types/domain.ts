/** Domain types shared across features. Database rows are mapped to these in src/services/mappers.ts. */

export type Color = 'w' | 'b';
export type GameStatus = 'active' | 'finished' | 'aborted';
export type GameResult = '1-0' | '0-1' | '1/2-1/2';
export type Termination =
  | 'checkmate'
  | 'stalemate'
  | 'threefold_repetition'
  | 'insufficient_material'
  | 'fifty_move_rule'
  | 'resignation'
  | 'draw_agreement';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface Profile {
  id: string;
  chessId: string;
  username: string;
  avatarUrl: string | null;
  createdAt: string;
}

/** What other players may see about someone. */
export interface PlayerSummary {
  id: string;
  chessId: string;
  username: string;
  avatarUrl: string | null;
}

/** Result of an exact Chess ID lookup (no internal ids exposed). */
export interface PublicPlayer {
  chessId: string;
  username: string;
  avatarUrl: string | null;
  isSelf: boolean;
}

export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'expired' | 'cancelled';

export interface Invitation {
  id: string;
  senderId: string;
  recipientId: string;
  status: InvitationStatus;
  gameId: string | null;
  expiresAt: string;
  createdAt: string;
  sender: PlayerSummary | null;
  recipient: PlayerSummary | null;
}

export interface OnlineGame {
  id: string;
  whitePlayerId: string;
  blackPlayerId: string;
  status: GameStatus;
  fen: string;
  pgn: string;
  currentTurn: Color;
  result: GameResult | null;
  termination: Termination | null;
  revision: number;
  plyCount: number;
  lastMoveFrom: string | null;
  lastMoveTo: string | null;
  lastMoveSan: string | null;
  drawOfferedBy: string | null;
  rematchRequestedBy: string | null;
  rematchGameId: string | null;
  previousGameId: string | null;
  createdAt: string;
  updatedAt: string;
  endedAt: string | null;
  white: PlayerSummary | null;
  black: PlayerSummary | null;
}

export interface PlayerStats {
  total: number;
  wins: number;
  losses: number;
  draws: number;
}

export type AiLevel = 'beginner' | 'easy' | 'medium' | 'hard' | 'master';
export const AI_LEVEL_IDS: readonly AiLevel[] = ['beginner', 'easy', 'medium', 'hard', 'master'];

export interface AiGameRecord {
  id: string;
  level: AiLevel;
  playerColor: Color;
  result: GameResult;
  termination: Termination;
  pgn: string;
  moveCount: number;
  finishedAt: string;
}
