import { useCallback, useId, useState, type FormEvent } from 'react';
import { Check, Search, Send, Swords, UserRound, X } from 'lucide-react';
import { OnlineGameRow } from '@/components/board/OnlineGameRow';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CopyButton } from '@/components/ui/CopyButton';
import { useAuth } from '@/features/auth/auth-context';
import { InvitationCountdown } from '@/features/online/IncomingInvitations';
import { useInvitations } from '@/features/online/invitations-context';
import { useAsync } from '@/hooks/useAsync';
import { useNow } from '@/hooks/useNow';
import { useT } from '@/i18n';
import { messageForCode } from '@/services/error-messages';
import { api, errorCodeOf } from '@/services/functions';
import { fetchMyGames } from '@/services/games';
import type { PublicPlayer } from '@/types/domain';
import { normalizeChessId } from '@/utils/chess-id';

type SearchState =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'found'; player: PublicPlayer }
  | { status: 'error'; message: string };

export function FriendsPage() {
  const t = useT();
  const { profile } = useAuth();
  const { incoming, outgoing, send, respond, cancel, busyIds } = useInvitations();
  const inputId = useId();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<SearchState>({ status: 'idle' });
  const [sending, setSending] = useState(false);
  const now = useNow(1000, incoming.length + outgoing.length > 0);
  const loadActive = useCallback(() => fetchMyGames({ status: 'active', limit: 10 }), []);
  const activeGames = useAsync(loadActive);

  if (!profile) return null;

  const onSearch = async (event: FormEvent) => {
    event.preventDefault();
    const chessId = normalizeChessId(query);
    if (!chessId) {
      setSearch({ status: 'error', message: t.online.invalidId });
      return;
    }
    if (chessId === profile.chessId) {
      setSearch({ status: 'error', message: t.online.selfLookup });
      return;
    }
    setSearch({ status: 'searching' });
    try {
      const { player } = await api.lookupPlayer(chessId);
      setSearch(player.isSelf ? { status: 'error', message: t.online.selfLookup } : { status: 'found', player });
    } catch (error) {
      setSearch({ status: 'error', message: messageForCode(errorCodeOf(error), t) });
    }
  };

  const found = search.status === 'found' ? search.player : null;
  const alreadyInvited = found ? outgoing.some((item) => item.recipient?.chessId === found.chessId && item.deadline > now) : false;
  const visibleOutgoing = outgoing.filter((item) => item.deadline > now);
  const visibleIncoming = incoming.filter((item) => item.deadline > now);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 md:py-14">
      <h1 className="text-4xl text-ink sm:text-5xl">{t.online.title}</h1>
      <p className="mt-3 max-w-xl text-lg text-muted">{t.online.subtitle}</p>

      <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-6">
          <Card className="p-5 sm:p-6">
            <form onSubmit={onSearch} noValidate>
              <label htmlFor={inputId} className="text-sm font-medium text-ink">
                {t.online.searchLabel}
              </label>
              <div className="mt-2 flex flex-col gap-2.5 sm:flex-row">
                <input
                  id={inputId}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    if (search.status === 'error') setSearch({ status: 'idle' });
                  }}
                  placeholder={t.online.searchPlaceholder}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  inputMode="text"
                  maxLength={16}
                  aria-invalid={search.status === 'error' || undefined}
                  aria-describedby={search.status === 'error' ? `${inputId}-error` : undefined}
                  className="h-12 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-4 text-base tracking-wide text-ink uppercase tabular placeholder:text-faint placeholder:normal-case focus:border-accent focus:outline-none"
                />
                <Button type="submit" size="lg" className="h-12" loading={search.status === 'searching'} icon={<Search className="size-4.5" aria-hidden="true" />}>
                  {search.status === 'searching' ? t.online.searching : t.online.search}
                </Button>
              </div>
              {search.status === 'error' && (
                <p id={`${inputId}-error`} role="alert" className="mt-3 text-sm text-danger">
                  {search.message}
                </p>
              )}
            </form>

            {found && (
              <div className="mt-5 flex animate-fade-up flex-col gap-4 rounded-2xl border border-line bg-surface-2/50 p-4 sm:flex-row sm:items-center motion-reduce:animate-none">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar src={found.avatarUrl} name={found.username} size="lg" />
                  <div className="min-w-0">
                    <p className="truncate text-lg font-medium text-ink">{found.username}</p>
                    <p className="text-sm text-muted tabular">{found.chessId}</p>
                  </div>
                </div>
                <Button
                  variant="accent"
                  loading={sending}
                  disabled={alreadyInvited}
                  icon={alreadyInvited ? <Check className="size-4" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
                  onClick={async () => {
                    setSending(true);
                    await send(found);
                    setSending(false);
                  }}
                >
                  {alreadyInvited ? t.online.inviteSent : t.online.invite}
                </Button>
              </div>
            )}
          </Card>

          {visibleIncoming.length > 0 && (
            <Card className="p-5 sm:p-6">
              <h2 className="text-lg text-ink">{t.online.incomingTitle}</h2>
              <ul className="mt-4 flex flex-col gap-3">
                {visibleIncoming.map((item) => {
                  const name = item.sender?.username ?? t.common.player;
                  const busy = busyIds.has(item.id);
                  return (
                    <li key={item.id} className="rounded-2xl border border-line p-4">
                      <div className="flex items-center gap-3">
                        <Avatar src={item.sender?.avatarUrl} name={name} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-ink">{name}</p>
                          <p className="text-xs text-muted tabular">{item.sender?.chessId}</p>
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void respond(item.id, 'decline')} aria-label={`${t.online.decline}: ${name}`}>
                            <X className="size-4" aria-hidden="true" />
                            <span className="hidden sm:inline">{t.online.decline}</span>
                          </Button>
                          <Button size="sm" variant="accent" loading={busy} onClick={() => void respond(item.id, 'accept')}>
                            {t.online.accept}
                          </Button>
                        </div>
                      </div>
                      <div className="mt-3">
                        <InvitationCountdown invitation={item} now={now} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          <Card className="p-5 sm:p-6">
            <h2 className="text-lg text-ink">{t.online.outgoingTitle}</h2>
            {visibleOutgoing.length === 0 ? (
              <p className="mt-3 text-sm text-faint">{t.online.noInvites}</p>
            ) : (
              <ul className="mt-4 flex flex-col gap-3">
                {visibleOutgoing.map((item) => {
                  const name = item.recipient?.username ?? t.common.player;
                  const busy = busyIds.has(item.id);
                  return (
                    <li key={item.id} className="rounded-2xl border border-line p-4">
                      <div className="flex items-center gap-3">
                        <Avatar src={item.recipient?.avatarUrl} name={name} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-ink">{name}</p>
                          <p className="text-xs text-muted">{t.online.waiting}</p>
                        </div>
                        <Button size="sm" variant="ghost" loading={busy} onClick={() => void cancel(item.id)}>
                          {t.online.cancelInvite}
                        </Button>
                      </div>
                      <div className="mt-3">
                        <InvitationCountdown invitation={item} now={now} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card className="p-5 sm:p-6">
            <div className="flex items-center gap-2 text-sm font-medium text-muted">
              <UserRound className="size-4" aria-hidden="true" />
              {t.online.shareTitle}
            </div>
            <p className="mt-3 font-display text-3xl tracking-wide text-ink tabular">{profile.chessId}</p>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t.online.shareBody}</p>
            <CopyButton text={profile.chessId} className="mt-4 w-full" size="md" />
          </Card>

          <Card className="p-2">
            <h2 className="flex items-center gap-2 px-3 pt-3 pb-1 text-lg text-ink">
              <Swords className="size-4.5 text-accent" aria-hidden="true" />
              {t.dashboard.activeGames}
            </h2>
            {activeGames.data && activeGames.data.length > 0 ? (
              <ul>
                {activeGames.data.map((game) => (
                  <OnlineGameRow key={game.id} game={game} userId={profile.id} />
                ))}
              </ul>
            ) : (
              <p className="px-3 pt-1 pb-4 text-sm text-faint">{activeGames.loading ? t.common.loading : t.dashboard.noGamesTitle}</p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
