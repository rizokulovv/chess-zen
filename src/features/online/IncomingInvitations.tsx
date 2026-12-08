import { Check, Swords, X } from 'lucide-react';
import { useNow } from '@/hooks/useNow';
import { fmt, useT } from '@/i18n';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { useInvitations, type PendingInvitation } from './invitations-context';

export function InvitationCountdown({ invitation, now }: { invitation: PendingInvitation; now: number }) {
  const t = useT();
  const total = Math.max(1, Date.parse(invitation.expiresAt) - Date.parse(invitation.createdAt)) || 120_000;
  const remainingMs = Math.max(0, invitation.deadline - now);
  const seconds = Math.ceil(remainingMs / 1000);
  const fraction = Math.min(1, remainingMs / total);
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-1 flex-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
        {/* Shrinks with a transform, not by animating width. */}
        <div
          className="h-full origin-left bg-accent transition-transform duration-1000 ease-linear motion-reduce:transition-none"
          style={{ transform: `scaleX(${fraction})` }}
        />
      </div>
      <span className="text-xs font-medium text-muted tabular">{fmt(t.online.expiresIn, { s: seconds })}</span>
    </div>
  );
}

/**
 * Global stack of incoming invitations with Accept / Decline. Only the
 * recipient ever sees these; the server re-checks that on every response.
 */
export function IncomingInvitations() {
  const t = useT();
  const { incoming, respond, busyIds } = useInvitations();
  const now = useNow(1000, incoming.length > 0);
  const visible = incoming.filter((item) => item.deadline > now);

  return (
    <section
      aria-label={t.online.incomingTitle}
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 bottom-3 z-[55] flex flex-col gap-2.5 sm:right-auto sm:bottom-5 sm:left-5 sm:w-[22rem]"
    >
      {visible.map((invitation) => {
        const name = invitation.sender?.username ?? t.common.player;
        const busy = busyIds.has(invitation.id);
        return (
          <article
            key={invitation.id}
            className="pointer-events-auto animate-slide-in rounded-2xl border border-line bg-surface p-4 shadow-lift motion-reduce:animate-none"
          >
            <div className="flex items-center gap-3">
              <Avatar src={invitation.sender?.avatarUrl} name={name} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
                  <Swords className="size-4" aria-hidden="true" />
                  {t.online.inviteTitle}
                </p>
                <p className="truncate text-sm text-ink">{fmt(t.online.inviteBody, { name })}</p>
                {invitation.sender?.chessId && <p className="text-xs text-faint tabular">{invitation.sender.chessId}</p>}
              </div>
            </div>
            <div className="mt-3">
              <InvitationCountdown invitation={invitation} now={now} />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => void respond(invitation.id, 'decline')}
                icon={<X className="size-4" aria-hidden="true" />}
              >
                {t.online.decline}
              </Button>
              <Button
                variant="accent"
                size="sm"
                loading={busy}
                onClick={() => void respond(invitation.id, 'accept')}
                icon={<Check className="size-4" aria-hidden="true" />}
              >
                {t.online.accept}
              </Button>
            </div>
          </article>
        );
      })}
    </section>
  );
}
