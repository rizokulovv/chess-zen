import { createContext, useContext } from 'react';
import type { Invitation, PublicPlayer } from '@/types/domain';

export interface PendingInvitation extends Invitation {
  /** Local clock deadline (ms), clamped so a skewed device clock can't extend it. */
  deadline: number;
}

export type RealtimeStatus = 'disabled' | 'connecting' | 'online' | 'offline';

export interface InvitationsContextValue {
  incoming: PendingInvitation[];
  outgoing: PendingInvitation[];
  connection: RealtimeStatus;
  busyIds: ReadonlySet<string>;
  send: (player: PublicPlayer) => Promise<boolean>;
  respond: (invitationId: string, action: 'accept' | 'decline') => Promise<void>;
  cancel: (invitationId: string) => Promise<void>;
}

export const InvitationsContext = createContext<InvitationsContextValue | null>(null);

export function useInvitations(): InvitationsContextValue {
  const ctx = useContext(InvitationsContext);
  if (!ctx) throw new Error('useInvitations must be used inside <InvitationsProvider>');
  return ctx;
}
