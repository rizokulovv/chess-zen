import { useMemo, useState, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { ArrowUpDown, Flag, Lightbulb, RotateCcw, SlidersHorizontal, Undo2, Volume2, VolumeX } from 'lucide-react';
import { GameResultDialog } from '@/components/board/GameResultDialog';
import { KeyboardMoveInput } from '@/components/board/KeyboardMoveInput';
import { MoveList } from '@/components/board/MoveList';
import { PlayerStrip } from '@/components/board/PlayerStrip';
import { ZenBoard } from '@/components/board/ZenBoard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Spinner } from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/toast-context';
import type { AiGameState } from '@/features/ai/ai-game';
import { loadCurrentAiGame } from '@/features/ai/ai-storage';
import { useAiGame } from '@/features/ai/useAiGame';
import { useAuth } from '@/features/auth/auth-context';
import { usePreferences } from '@/features/settings/preferences-context';
import { BOARD_THEMES } from '@/lib/chess/board-themes';
import { capturedPieces, opposite, resultFor } from '@/lib/chess/game-utils';
import { fmt, useT } from '@/i18n';
import type { Color } from '@/types/domain';
import { cn } from '@/utils/cn';

function ControlButton({
  label,
  icon,
  onClick,
  disabled,
  active,
  loading,
}: {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  loading?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      aria-pressed={active}
      className={cn(
        'flex flex-col items-center gap-1 rounded-2xl px-2 py-2.5 text-xs font-medium transition-colors disabled:opacity-40 motion-reduce:transition-none',
        active ? 'bg-accent-soft text-accent-strong' : 'text-muted hover:bg-surface-2 hover:text-ink',
      )}
    >
      {loading ? <Spinner className="size-5" /> : icon}
      <span className="leading-tight">{label}</span>
    </button>
  );
}

function AiGameView({ initial }: { initial: AiGameState }) {
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const { prefs, setPref } = usePreferences();
  const { profile } = useAuth();
  const ai = useAiGame(initial);
  const { game, outcome } = ai;
  const [flipped, setFlipped] = useState(false);
  const [confirm, setConfirm] = useState<'resign' | 'restart' | null>(null);
  const [dismissedResultFor, setDismissedResultFor] = useState<string | null>(null);

  const baseOrientation: Color = prefs.orientation === 'white' ? 'w' : game.playerColor;
  const orientation = flipped ? opposite(baseOrientation) : baseOrientation;
  const captured = useMemo(() => capturedPieces(ai.history), [ai.history]);
  const levelName = t.ai.levels[game.level].name;
  const playerName = profile?.username ?? t.common.you;
  const computerName = `${t.ai.computer} · ${levelName}`;
  const lastSan = ai.history.at(-1)?.san;

  const playerTurn = !outcome.over && ai.turn === game.playerColor;
  const finalOutcome = outcome.over ? resultFor(outcome.result, game.playerColor) : null;
  const status = finalOutcome
    ? finalOutcome === 'win'
      ? t.game.resultWin
      : finalOutcome === 'loss'
        ? t.game.resultLoss
        : t.game.resultDraw
    : ai.engineFailed || ai.engineStatus === 'error'
      ? t.ai.engineError
      : ai.thinking
        ? t.ai.thinking
        : ai.engineStatus === 'loading' && !playerTurn
          ? t.ai.engineLoading
          : ai.checkSquare && playerTurn
            ? `${t.game.check} · ${t.game.yourTurn}`
            : t.game.yourTurn;

  const strip = (color: Color) => {
    const isPlayer = color === game.playerColor;
    const mine = color === 'w' ? captured.byWhite : captured.byBlack;
    const advantage = color === 'w' ? captured.balance : -captured.balance;
    return (
      <PlayerStrip
        name={isPlayer ? playerName : computerName}
        avatarUrl={isPlayer ? profile?.avatarUrl : null}
        color={color}
        active={!outcome.over && ai.turn === color}
        captured={mine}
        advantage={advantage}
        status={!isPlayer && ai.thinking ? t.ai.thinking : null}
        isYou={isPlayer && Boolean(profile)}
      />
    );
  };

  const onHint = async () => {
    const result = await ai.requestHint();
    if (result === 'unavailable') toast.info(t.ai.hintUnavailable);
  };

  const hintColor = BOARD_THEMES[prefs.boardTheme].hintArrow;
  const arrows = ai.hint ? [{ startSquare: ai.hint.from, endSquare: ai.hint.to, color: hintColor }] : [];
  const topColor = opposite(orientation);
  const resultOpen = outcome.over && dismissedResultFor !== game.id;

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-3 py-5 sm:px-6 md:py-8 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-8">
      <div className="mx-auto flex w-full max-w-[min(100%,max(20rem,calc(100dvh-16rem)))] flex-col gap-2">
        {strip(topColor)}
        <ZenBoard
          fen={ai.fen}
          orientation={orientation}
          movableColor={game.playerColor}
          interactive={playerTurn}
          onMove={ai.playerMove}
          lastMove={ai.lastMove}
          checkSquare={ai.checkSquare}
          arrows={arrows}
        />
        {strip(orientation)}
        <p className="sr-only" aria-live="polite">
          {lastSan ? fmt(t.game.lastMove, { move: lastSan }) : ''}
        </p>
      </div>

      <aside className="flex flex-col gap-4">
        <Card className="p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-muted">{levelName}</p>
              <p className="mt-1 font-display text-xl text-ink" aria-live="polite">
                {status}
              </p>
            </div>
            {ai.thinking && <Spinner className="mt-1 text-accent" />}
          </div>
          {outcome.over && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm text-muted">
                <span className="font-medium text-ink tabular">{outcome.result.replaceAll('1/2', '½')}</span>
                <span aria-hidden="true">·</span>
                <span className="sr-only">,</span>{' '}
                <span>{t.game.reasons[outcome.termination]}</span>
              </p>
              {!resultOpen && (
                <Button size="sm" variant="secondary" onClick={() => setDismissedResultFor(null)}>
                  {t.game.showResult}
                </Button>
              )}
            </div>
          )}
          {(ai.engineFailed || ai.engineStatus === 'error') && (
            <div className="mt-3 flex gap-2">
              {ai.engineFailed && ai.engineStatus === 'ready' ? (
                <Button size="sm" onClick={ai.retryEngine}>
                  {t.common.retry}
                </Button>
              ) : (
                <Button size="sm" onClick={() => window.location.reload()}>
                  {t.common.reload}
                </Button>
              )}
            </div>
          )}
          {ai.hint && (
            <p className="mt-3 flex items-center gap-2 rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent-strong">
              <Lightbulb className="size-4" aria-hidden="true" />
              {fmt(t.ai.hintShown, { move: ai.hint.san })}
            </p>
          )}
          <p className="mt-3 text-xs text-faint">{t.ai.relaxMode}</p>
        </Card>

        <Card className="grid grid-cols-3 gap-1 p-2 sm:grid-cols-6 lg:grid-cols-3">
          <ControlButton label={t.game.undo} icon={<Undo2 className="size-4.5" aria-hidden="true" />} onClick={ai.undo} disabled={!ai.canUndo} />
          <ControlButton
            label={t.game.hint}
            icon={<Lightbulb className="size-4.5" aria-hidden="true" />}
            onClick={() => void onHint()}
            disabled={!playerTurn || ai.engineStatus !== 'ready'}
            loading={ai.hintLoading}
          />
          <ControlButton label={t.game.flip} icon={<ArrowUpDown className="size-4.5" aria-hidden="true" />} onClick={() => setFlipped((f) => !f)} active={flipped} />
          <ControlButton
            label={prefs.sound ? t.game.soundOff : t.game.soundOn}
            icon={prefs.sound ? <Volume2 className="size-4.5" aria-hidden="true" /> : <VolumeX className="size-4.5" aria-hidden="true" />}
            onClick={() => setPref('sound', !prefs.sound)}
          />
          <ControlButton
            label={t.game.restart}
            icon={<RotateCcw className="size-4.5" aria-hidden="true" />}
            onClick={() => (game.sans.length > 0 && !outcome.over ? setConfirm('restart') : ai.restart())}
          />
          <ControlButton
            label={t.game.resign}
            icon={<Flag className="size-4.5" aria-hidden="true" />}
            onClick={() => setConfirm('resign')}
            disabled={outcome.over}
          />
        </Card>

        <Card className="flex min-h-0 flex-col">
          <h2 className="border-b border-line px-4 py-3 font-sans text-sm font-medium text-ink">{t.game.moves}</h2>
          <MoveList sans={game.sans} className="max-h-64 lg:max-h-[min(22rem,40dvh)]" />
        </Card>

        <Card className="p-4">
          <KeyboardMoveInput fen={ai.fen} disabled={!playerTurn} onMove={ai.playerMove} />
        </Card>

        <Button variant="ghost" onClick={() => navigate('/play/ai')} icon={<SlidersHorizontal className="size-4" aria-hidden="true" />}>
          {t.ai.changeSetup}
        </Button>
      </aside>

      <ConfirmDialog
        open={confirm === 'resign'}
        title={t.game.confirmResignTitle}
        description={t.game.confirmResignBody}
        confirmLabel={t.game.resign}
        tone="danger"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          ai.resign();
        }}
      />
      <ConfirmDialog
        open={confirm === 'restart'}
        title={t.game.confirmRestartTitle}
        description={t.game.confirmRestartBody}
        confirmLabel={t.game.restart}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          ai.restart();
        }}
      />
      {outcome.over && (
        <GameResultDialog
          open={resultOpen}
          onClose={() => setDismissedResultFor(game.id)}
          result={outcome.result}
          termination={outcome.termination}
          perspective={game.playerColor}
          primaryAction={
            <Button data-autofocus onClick={ai.restart}>
              {t.game.newGame}
            </Button>
          }
          secondaryActions={
            <>
              <Button variant="secondary" onClick={() => navigate(`/history/ai/${game.id}`)}>
                {t.game.review}
              </Button>
              <Button variant="secondary" onClick={() => navigate('/play/ai')}>
                {t.ai.changeSetup}
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}

export function AiGamePage() {
  const [initial] = useState(loadCurrentAiGame);
  if (!initial) return <Navigate to="/play/ai" replace />;
  return <AiGameView initial={initial} />;
}
