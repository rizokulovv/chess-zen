import { requireSupabase } from '@/lib/supabase/client';
import type { Invitation } from '@/types/domain';
import { INVITATION_SELECT, mapInvitation, type InvitationRow } from './mappers';

/** Pending invitations sent to or by the user that have not yet expired. */
export async function fetchPendingInvitations(): Promise<Invitation[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('game_invitations')
    .select(INVITATION_SELECT)
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(20)
    .returns<InvitationRow[]>();
  if (error) throw error;
  return (data ?? []).map((row) => mapInvitation(row));
}

export async function fetchInvitation(id: string): Promise<Invitation | null> {
  const client = requireSupabase();
  const { data, error } = await client.from('game_invitations').select(INVITATION_SELECT).eq('id', id).maybeSingle<InvitationRow>();
  if (error) throw error;
  return data ? mapInvitation(data) : null;
}
