import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/features/auth/auth-context';
import { usePreferences } from '@/features/settings/preferences-context';
import { useToast } from '@/components/ui/toast-context';
import { sounds } from '@/lib/chess/sounds';
import { fmt, useT } from '@/i18n';
import { messageForCode } from '@/services/error-messages';
import { api, errorCodeOf } from '@/services/functions';
import { fetchInvitation, fetchPendingInvitations } from '@/services/invitations';
import { mapInvitation, type InvitationRow } from '@/services/mappers';
import type { Invitation, PublicPlayer } from '@/types/domain';
import { InvitationsContext, type InvitationsContextValue, type PendingInvitation, type RealtimeStatus } from './invitations-context';

const SYNC_INTERVAL_MS = 15_000;
/** Keep an invitation on screen briefly past its deadline so the server-side expiry wins races. */
const EXPIRY_GRACE_MS = 1_500;
const NO_ITEMS: PendingInvitation[] = [];

function withDeadline(invitation: Invitation, previous?: PendingInvitation): PendingInvitation {
  if (previous) return { ...invitation, deadline: previous.deadline };
  const now = Date.now();
  const expires = Date.parse(invitation.expiresAt);
  const ttl = Math.max(0, expires - Date.parse(invitation.createdAt)) || 120_000;
  const remaining = Math.min(Math.max(expires - now, 0), ttl);
  return { ...invitation, deadline: now + remaining };
}

interface Store {
  owner: string | null;
  items: PendingInvitation[];
}

/**
 * Live invitation feed for the signed-in user over a private Realtime channel
 * ("user:<id>"), with periodic re-sync as a safety net. Server state decides;
 * this provider only mirrors it and routes both players into accepted games.
 */
export function InvitationsProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const { prefs } = usePreferences();
  const { profile } = useAuth();
  const userId = profile?.id ?? null;

  const [store, setStore] = useState<Store>({ owner: null, items: [] });
  const [connection, setConnection] = useState<Exclude<RealtimeStatus, 'disabled'>>('connecting');
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const items = store.owner === userId ? store.items : NO_ITEMS;

  const itemsRef = useRef(items);
  const profileRef = useRef(profile);
  const soundOn = useRef(prefs.sound);
  const handled = useRef(new Set<string>());
  useEffect(() => {
    itemsRef.current = items;
    profileRef.current = profile;
    soundOn.current = prefs.sound;
  }, [items, profile, prefs.sound]);

  const mutate = useCallback((owner: string, fn: (list: PendingInvitation[]) => PendingInvitation[]) => {
    setStore((s) => ({ owner, items: fn(s.owner === owner ? s.items : []) }));
  }, []);

  const setBusy = useCallback((id: string, value: boolean) => {
    setBusyIds((current) => {
      const next = new Set(current);
      if (value) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  /** Reacts once to an invitation reaching a final state. */
  const handleFinal = useCallback(
    (owner: string, row: Pick<InvitationRow, 'id' | 'status' | 'sender_id' | 'recipient_id' | 'game_id'>, known?: PendingInvitation) => {
      mutate(owner, (list) => list.filter((item) => item.id !== row.id));
      if (handled.current.has(row.id)) return;
      handled.current.add(row.id);
      const iAmSender = row.sender_id === owner;
      const otherName = (iAmSender ? known?.recipient?.username : known?.sender?.username) ?? t.common.player;
      if (iAmSender && row.status === 'accepted' && row.game_id) {
        toast.success(fmt(t.online.accepted, { name: otherName }));
        if (soundOn.current) sounds.play('notify');
        navigate(`/play/online/${row.game_id}`);
      } else if (iAmSender && row.status === 'declined' && known) {
        toast.info(fmt(t.online.declined, { name: otherName }));
      } else if (row.status === 'expired' && known) {
        toast.info(t.online.expired);
      } else if (!iAmSender && row.status === 'cancelled' && known) {
        toast.info(t.online.cancelled);
      }
    },
    [mutate, navigate, toast, t],
  );

  const announceIncoming = useCallback(
    (invitation: Invitation) => {
      if (soundOn.current) sounds.play('notify');
      toast.show({
        id: `invite-${invitation.id}`,
        tone: 'info',
        title: t.online.inviteTitle,
        body: fmt(t.online.inviteBody, { name: invitation.sender?.username ?? t.common.player }),
      });
    },
    [toast, t],
  );

  /** Full re-sync with the server (initial load, reconnects, periodic safety net). */
  const sync = useCallback(
    async (owner: string, announce: boolean) => {
      let list: Invitation[];
      try {
        list = await fetchPendingInvitations();
      } catch (error) {
        console.error('invitation sync failed', error);
        return;
      }
      const previous = itemsRef.current;
      mutate(owner, (current) => list.map((inv) => withDeadline(inv, current.find((c) => c.id === inv.id))));
      for (const inv of list) {
        if (announce && inv.recipientId === owner && !previous.some((p) => p.id === inv.id)) announceIncoming(inv);
      }
      // Invitations that vanished from the pending list reached a final state while we weren't listening.
      for (const gone of previous.filter((p) => !list.some((l) => l.id === p.id))) {
        fetchInvitation(gone.id)
          .then((final) => {
            if (final && final.status !== 'pending') {
              handleFinal(owner, { id: final.id, status: final.status, sender_id: final.senderId, recipient_id: final.recipientId, game_id: final.gameId }, gone);
            }
          })
          .catch(() => undefined);
      }
    },
    [mutate, announceIncoming, handleFinal],
  );

  // Initial load + private Realtime channel for this user.
  useEffect(() => {
    const client = supabase;
    if (!client || !userId) return;
    let disposed = false;
    let channel: RealtimeChannel | null = null;
    let hadError = false;

    const onChange = (payload: RealtimePostgresChangesPayload<InvitationRow>) => {
      if (disposed || payload.eventType === 'DELETE') return;
      const row = payload.new;
      const known = itemsRef.current.find((item) => item.id === row.id);
      if (row.status !== 'pending') {
        handleFinal(userId, row, known);
        return;
      }
      if (known) return;
      fetchInvitation(row.id)
        .then((invitation) => {
          if (disposed || !invitation || invitation.status !== 'pending') return;
          mutate(userId, (list) => (list.some((i) => i.id === invitation.id) ? list : [withDeadline(invitation), ...list]));
          if (invitation.recipientId === userId) announceIncoming(invitation);
        })
        .catch(() => undefined);
    };

    const initial = setTimeout(() => void sync(userId, false), 0);

    void (async () => {
      try {
        await client.realtime.setAuth();
      } catch {
        /* retried by the socket */
      }
      if (disposed) return;
      const ch = client.channel(`user:${userId}`, { config: { private: true, presence: { key: userId } } });
      channel = ch;
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'game_invitations', filter: `recipient_id=eq.${userId}` }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'game_invitations', filter: `sender_id=eq.${userId}` }, onChange)
        .subscribe((status) => {
          if (disposed) return;
          if (status === 'SUBSCRIBED') {
            setConnection('online');
            void ch.track({ online_at: new Date().toISOString() });
            if (hadError) void sync(userId, true);
            hadError = false;
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            hadError = true;
            setConnection('offline');
          }
        });
    })();

    return () => {
      disposed = true;
      clearTimeout(initial);
      if (channel) void client.removeChannel(channel);
    };
  }, [userId, sync, mutate, handleFinal, announceIncoming]);

  // Safety-net re-sync and catch-up on focus / network return.
  useEffect(() => {
    if (!userId) return;
    const run = () => {
      if (document.visibilityState === 'visible') void sync(userId, true);
    };
    const timer = setInterval(run, SYNC_INTERVAL_MS);
    document.addEventListener('visibilitychange', run);
    window.addEventListener('online', run);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', run);
      window.removeEventListener('online', run);
    };
  }, [userId, sync]);

  // Drop invitations locally once their deadline has passed.
  const hasItems = items.length > 0;
  useEffect(() => {
    if (!userId || !hasItems) return;
    const timer = setInterval(() => {
      const now = Date.now();
      for (const item of itemsRef.current) {
        if (item.deadline + EXPIRY_GRACE_MS < now) {
          handleFinal(userId, { id: item.id, status: 'expired', sender_id: item.senderId, recipient_id: item.recipientId, game_id: null }, item);
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [userId, hasItems, handleFinal]);

  const send = useCallback(
    async (player: PublicPlayer): Promise<boolean> => {
      const me = profileRef.current;
      if (!me) return false;
      try {
        const { invitation } = await api.sendInvitation(player.chessId);
        const mapped = mapInvitation(invitation, {
          sender: { id: me.id, chessId: me.chessId, username: me.username, avatarUrl: me.avatarUrl },
          recipient: { id: invitation.recipient_id, chessId: player.chessId, username: player.username, avatarUrl: player.avatarUrl },
        });
        mutate(me.id, (list) => [withDeadline(mapped), ...list.filter((item) => item.id !== mapped.id)]);
        toast.success(t.online.inviteSent);
        return true;
      } catch (error) {
        toast.error(messageForCode(errorCodeOf(error), t));
        return false;
      }
    },
    [mutate, toast, t],
  );

  const act = useCallback(
    async (invitationId: string, action: 'accept' | 'decline' | 'cancel') => {
      const owner = profileRef.current?.id;
      if (!owner) return;
      setBusy(invitationId, true);
      try {
        const result = await api.respondToInvitation(invitationId, action);
        handled.current.add(invitationId);
        mutate(owner, (list) => list.filter((item) => item.id !== invitationId));
        if (result.outcome === 'accepted' && result.gameId) navigate(`/play/online/${result.gameId}`);
        else if (result.outcome === 'expired') toast.info(t.online.expired);
      } catch (error) {
        const code = errorCodeOf(error);
        toast.error(messageForCode(code, t));
        if (code === 'invitation_expired' || code === 'invitation_not_pending' || code.startsWith('not_invitation_')) {
          handled.current.add(invitationId);
          mutate(owner, (list) => list.filter((item) => item.id !== invitationId));
        }
      } finally {
        setBusy(invitationId, false);
      }
    },
    [mutate, navigate, setBusy, toast, t],
  );

  const respond = useCallback((id: string, action: 'accept' | 'decline') => act(id, action), [act]);
  const cancel = useCallback((id: string) => act(id, 'cancel'), [act]);

  const value = useMemo<InvitationsContextValue>(
    () => ({
      incoming: items.filter((item) => item.recipientId === userId),
      outgoing: items.filter((item) => item.senderId === userId),
      connection: !supabase || !userId ? 'disabled' : connection,
      busyIds,
      send,
      respond,
      cancel,
    }),
    [items, userId, connection, busyIds, send, respond, cancel],
  );

  return <InvitationsContext.Provider value={value}>{children}</InvitationsContext.Provider>;
}
