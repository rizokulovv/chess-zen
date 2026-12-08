import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { ArrowUpDown, Download, Flag, Handshake, RefreshCcw, Swords, Volume2, VolumeX, WifiOff } from 'lucide-react';
import { GameResultDialog } from '@/components/board/GameResultDialog';
import { KeyboardMoveInput } from '@/components/board/KeyboardMoveInput';
import { MoveList } from '@/components/board/MoveList';
import { PlayerStrip } from '@/components/board/PlayerStrip';
import { ZenBoard } from '@/components/board/ZenBoard';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CopyButton } from '@/components/ui/CopyButton';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingState } from '@/components/ui/Spinner';
import { useAuth } from '@/features/auth/auth-context';
import { useOnlineGame } from '@/features/online/useOnlineGame';
import { usePreferences } from '@/features/settings/preferences-context';
import { opposite, resultFor } from '@/lib/chess/game-utils';
import { fmt, useT } from '@/i18n';
import type { Color } from '@/types/domain';
import { downloadText, pgnFilename } from '@/utils/download';
import { cn } from '@/utils/cn';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Banner({ tone = 'neutral', children }: { tone?: 'neutral' | 'accent' | 'warn'; children: ReactNode }) {
  return (
    <div
      className={cn(
        'rounded-2xl px-4 py-3 text-sm',
        tone === 'accent' && 'bg-accent-soft text-accent-strong',
        tone === 'warn' && 'bg-warn-soft text-warn',
        tone === 'neutral' && 'bg-surface-2 text-muted',
      )}
    >
      {children}
    </div>
  );
}

function OnlineGameView({ gameId, userId }: { gameId: string; userId: string }) {
  const t = useT();
  const navigate = useNavigate();
  const { prefs, setPref } = usePreferences();
  const online = useOnlineGame(gameId, userId);
  const { game, myColor } = online;
  const [flipped, setFlipped] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const [resultDismissed, setResultDismissed] = useState(false);

  // Follow a rematch created while this page is open (by either player).
  const seenRematch = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!game) return;
    const previous = seenRematch.current;
    seenRematch.current = game.rematchGameId;
    if (previous === null && game.rematchGameId) navigate(`/play/online/${game.rematchGameId}`);
  }, [game, navigate]);

  if (online.loadError === 'not_found' || (game && !myColor)) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <EmptyState
          icon={<Swords className="size-4.5" aria-hidden="true" />}
          title={t.online.gameNotFound}
          action={<ButtonLink to="/play/friends">{t.online.backToFriends}</ButtonLink>}
        />
      </div>
    );
  }
  if (online.loadError === 'error' && !game) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <EmptyState
          icon={<WifiOff className="size-4.5" aria-hidden="true" />}
          title={t.common.somethingWrong}
          body={t.common.networkError}
          action={<Button onClick={() => void online.refresh()}>{t.common.retry}</Button>}
        />
      </div>
    );
  }
  if (!game || !myColor || !online.displayFen) return <LoadingState label={t.common.loading} className="min-h-[60dvh]" />;

  const active = game.status === 'active';
  const baseOrientation: Color = prefs.orientation === 'white' ? 'w' : myColor;
  const orientation = flipped ? opposite(baseOrientation) : baseOrientation;
  const opponentName = online.opponent?.username ?? t.common.player;
  const drawFromOpponent = Boolean(game.drawOfferedBy && game.drawOfferedBy !== userId);
  const drawFromMe = game.drawOfferedBy === userId;
  const rematchFromOpponent = Boolean(game.rematchRequestedBy && game.rematchRequestedBy !== userId);
  const rematchFromMe = game.rematchRequestedBy === userId;
  const sans = online.position?.sans ?? [];
  const lastSan = online.pending?.san ?? sans.at(-1);

  const strip = (color: Color) => {
    const isMe = color === myColor;
    const player = color === 'w' ? game.white : game.black;
    const capturedList = color === 'w' ? online.captured.byWhite : online.captured.byBlack;
    const advantage = color === 'w' ? online.captured.balance : -online.captured.balance;
    return (
      <PlayerStrip
        name={player?.username ?? t.common.player}
        avatarUrl={player?.avatarUrl}
        color={color}
        active={active && game.currentTurn === color}
        captured={capturedList}
        advantage={advantage}
        online={isMe ? undefined : online.opponentOnline}
        isYou={isMe}
        status={!isMe && active && game.currentTurn === color ? t.game.opponentTurn : null}
      />
    );
  };

  const finalOutcome = !active && game.result && myColor ? resultFor(game.result, myColor) : null;
  const status = !active
    ? finalOutcome === 'win'
      ? t.game.resultWin
      : finalOutcome === 'loss'
        ? t.game.resultLoss
        : finalOutcome === 'draw'
          ? t.game.resultDraw
          : t.game.gameOver
    : online.pending
      ? t.online.sending
      : online.isMyTurn
        ? online.checkSquare
          ? `${t.game.check} · ${t.game.yourTurn}`
          : t.game.yourTurn
        : t.game.opponentTurn;

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-3 py-5 sm:px-6 md:py-8 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-8">
      <div className="mx-auto flex w-full max-w-[min(100%,max(20rem,calc(100dvh-16rem)))] flex-col gap-2">
        {strip(opposite(orientation))}
        <ZenBoard
          fen={online.displayFen}
          orientation={orientation}
          movableColor={myColor}
          interactive={online.isMyTurn}
          onMove={online.submitMove}
          lastMove={online.lastMove}
          checkSquare={online.checkSquare}
        />
        {strip(orientation)}
        <p className="sr-only" aria-live="polite">
          {lastSan ? fmt(t.game.lastMove, { move: lastSan }) : ''}
        </p>
      </div>

      <aside className="flex flex-col gap-4">
        <Card className="flex flex-col gap-3 p-4">
          <div>
            <p className="text-sm text-muted">
              {fmt(t.online.playingAs, { color: myColor === 'w' ? t.game.whitePieces : t.game.blackPieces })}
            </p>
            <p className="mt-1 font-display text-xl text-ink" aria-live="polite">
              {status}
            </p>
          </div>
          {online.connection === 'reconnecting' && (
            <Banner tone="warn">
              <span className="flex items-center gap-2">
                <WifiOff className="size-4 shrink-0" aria-hidden="true" />
                {t.online.connectionLost}
              </span>
            </Banner>
          )}
          {active && drawFromOpponent && (
            <Banner tone="accent">
              <p className="font-medium">{t.online.drawOfferReceived}</p>
              <div className="mt-2.5 flex gap-2">
                <Button size="sm" variant="accent" loading={online.busy === 'draw'} onClick={() => void online.draw('accept')}>
                  {t.online.acceptDraw}
                </Button>
                <Button size="sm" variant="secondary" disabled={online.busy === 'draw'} onClick={() => void online.draw('decline')}>
                  {t.online.declineDraw}
                </Button>
              </div>
            </Banner>
          )}
          {active && drawFromMe && (
            <Banner>
              <p>{t.online.drawOffered}</p>
              <Button size="sm" variant="ghost" className="mt-2 -ml-2" loading={online.busy === 'draw'} onClick={() => void online.draw('cancel')}>
                {t.online.cancelDraw}
              </Button>
            </Banner>
          )}
          {!active && rematchFromOpponent && !game.rematchGameId && (
            <Banner tone="accent">
              <p className="font-medium">{t.online.rematchReceived}</p>
              <div className="mt-2.5 flex gap-2">
                <Button size="sm" variant="accent" loading={online.busy === 'rematch'} onClick={() => void online.rematch('accept')}>
                  {t.online.acceptRematch}
                </Button>
                <Button size="sm" variant="secondary" disabled={online.busy === 'rematch'} onClick={() => void online.rematch('decline')}>
                  {t.online.declineDraw}
                </Button>
              </div>
            </Banner>
          )}
          {!active && rematchFromMe && !game.rematchGameId && (
            <Banner>
              <p>{t.online.rematchRequested}</p>
              <Button size="sm" variant="ghost" className="mt-2 -ml-2" loading={online.busy === 'rematch'} onClick={() => void online.rematch('cancel')}>
                {t.online.cancelInvite}
              </Button>
            </Banner>
          )}
          {!active && game.result && game.termination && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted">
                <span className="font-medium text-ink tabular">{game.result.replaceAll('1/2', '½')}</span> · {t.game.reasons[game.termination]}
              </p>
              {resultDismissed && (
                <Button size="sm" variant="secondary" onClick={() => setResultDismissed(false)}>
                  {t.game.showResult}
                </Button>
              )}
            </div>
          )}
        </Card>

        <Card className="grid grid-cols-4 gap-1 p-2">
          {active ? (
            <>
              <ToolButton
                label={t.online.offerDraw}
                icon={<Handshake className="size-4.5" aria-hidden="true" />}
                onClick={() => void online.draw('offer')}
                disabled={drawFromMe || drawFromOpponent || online.busy !== null}
              />
              <ToolButton label={t.game.resign} icon={<Flag className="size-4.5" aria-hidden="true" />} onClick={() => setConfirmResign(true)} disabled={online.busy !== null} />
            </>
          ) : (
            <>
              <ToolButton
                label={t.online.rematch}
                icon={<RefreshCcw className="size-4.5" aria-hidden="true" />}
                onClick={() => (game.rematchGameId ? navigate(`/play/online/${game.rematchGameId}`) : void online.rematch('request'))}
                disabled={rematchFromMe || online.busy !== null}
              />
              <ToolButton
                label={t.game.downloadPgn}
                icon={<Download className="size-4.5" aria-hidden="true" />}
                onClick={() => downloadText(game.pgn, pgnFilename(game.id, game.createdAt))}
              />
            </>
          )}
          <ToolButton label={t.game.flip} icon={<ArrowUpDown className="size-4.5" aria-hidden="true" />} onClick={() => setFlipped((f) => !f)} />
          <ToolButton
            label={prefs.sound ? t.game.soundOff : t.game.soundOn}
            icon={prefs.sound ? <Volume2 className="size-4.5" aria-hidden="true" /> : <VolumeX className="size-4.5" aria-hidden="true" />}
            onClick={() => setPref('sound', !prefs.sound)}
          />
        </Card>

        <Card className="flex min-h-0 flex-col">
          <div className="flex items-center justify-between border-b border-line px-4 py-2">
            <h2 className="font-sans text-sm font-medium text-ink">{t.game.moves}</h2>
            <CopyButton text={game.pgn} label={t.game.copyPgn} copiedLabel={t.game.pgnCopied} variant="ghost" />
          </div>
          <MoveList sans={sans} pendingSan={online.pending?.san} className="max-h-64 lg:max-h-[min(22rem,38dvh)]" />
        </Card>

        {active && (
          <Card className="p-4">
            <KeyboardMoveInput fen={online.displayFen} disabled={!online.isMyTurn} onMove={online.submitMove} />
          </Card>
        )}

        <p className="px-1 text-xs text-faint">
          {opponentName} · {online.opponentOnline ? t.online.opponentOnline : t.online.opponentOffline}
        </p>
      </aside>

      <ConfirmDialog
        open={confirmResign}
        title={t.game.confirmResignTitle}
        description={t.game.confirmResignBody}
        confirmLabel={t.game.resign}
        tone="danger"
        busy={online.busy === 'resign'}
        onCancel={() => setConfirmResign(false)}
        onConfirm={async () => {
          await online.resign();
          setConfirmResign(false);
        }}
      />

      {!active && game.result && game.termination && (
        <GameResultDialog
          open={!resultDismissed}
          onClose={() => setResultDismissed(true)}
          result={game.result}
          termination={game.termination}
          perspective={myColor}
          primaryAction={
            game.rematchGameId ? (
              <Button data-autofocus onClick={() => navigate(`/play/online/${game.rematchGameId}`)}>
                {t.online.rematch}
              </Button>
            ) : rematchFromOpponent ? (
              <Button
                data-autofocus
                variant="accent"
                loading={online.busy === 'rematch'}
                onClick={() => void online.rematch('accept')}
              >
                {t.online.acceptRematch}
              </Button>
            ) : (
              <Button
                data-autofocus
                loading={online.busy === 'rematch'}
                disabled={rematchFromMe}
                onClick={() => void online.rematch('request')}
                icon={<RefreshCcw className="size-4" aria-hidden="true" />}
              >
                {rematchFromMe ? t.online.waiting : t.online.rematch}
              </Button>
            )
          }
          secondaryActions={
            <>
              <Button variant="secondary" onClick={() => navigate(`/history/online/${game.id}`)}>
                {t.game.review}
              </Button>
              <Button variant="secondary" onClick={() => navigate('/play/friends')}>
                {t.online.backToFriends}
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}

function ToolButton({ label, icon, onClick, disabled }: { label: string; icon: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex flex-col items-center gap-1 rounded-2xl px-1.5 py-2.5 text-center text-xs leading-tight font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-40 motion-reduce:transition-none"
    >
      {icon}
      {label}
    </button>
  );
}

/** Route entry: validates the id and remounts the view per game (e.g. after a rematch). */
export function OnlineGameRoute() {
  const { gameId } = useParams();
  const { profile } = useAuth();
  if (!gameId || !UUID_RE.test(gameId)) return <Navigate to="/play/friends" replace />;
  if (!profile) return null;
  return <OnlineGameView key={gameId} gameId={gameId.toLowerCase()} userId={profile.id} />;
}
