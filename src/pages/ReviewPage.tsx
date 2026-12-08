import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { Chess } from 'chess.js';
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Download, FileSearch } from 'lucide-react';
import { MoveList } from '@/components/board/MoveList';
import { ZenBoard } from '@/components/board/ZenBoard';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CopyButton } from '@/components/ui/CopyButton';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingState } from '@/components/ui/Spinner';
import { findAiRecord } from '@/features/ai/ai-storage';
import { useAuth } from '@/features/auth/auth-context';
import { usePreferences } from '@/features/settings/preferences-context';
import { useAsync } from '@/hooks/useAsync';
import { chessFromPgn, kingSquare, START_FEN } from '@/lib/chess/game-utils';
import { fmt, useT } from '@/i18n';
import { fetchGame } from '@/services/games';
import { colorOf } from '@/services/mappers';
import type { Color, GameResult, Termination } from '@/types/domain';
import { downloadText, pgnFilename } from '@/utils/download';
import { formatDate } from '@/utils/format';

interface ReviewData {
  id: string;
  pgn: string;
  white: string;
  black: string;
  result: GameResult | null;
  termination: Termination | null;
  perspective: Color;
  date: string;
}

interface Frame {
  fen: string;
  lastMove: { from: string; to: string } | null;
  checkSquare: string | null;
}

function buildFrames(pgn: string): { sans: string[]; frames: Frame[] } | null {
  try {
    const source = chessFromPgn(pgn);
    const moves = source.history({ verbose: true });
    const board = new Chess();
    const frames: Frame[] = [{ fen: START_FEN, lastMove: null, checkSquare: null }];
    for (const move of moves) {
      board.move(move.san);
      frames.push({
        fen: board.fen(),
        lastMove: { from: move.from, to: move.to },
        checkSquare: board.inCheck() ? kingSquare(board, board.turn()) : null,
      });
    }
    return { sans: moves.map((m) => m.san), frames };
  } catch {
    return null;
  }
}

function ReviewView({ data }: { data: ReviewData }) {
  const t = useT();
  const { prefs } = usePreferences();
  const parsed = useMemo(() => buildFrames(data.pgn), [data.pgn]);
  const total = parsed ? parsed.frames.length - 1 : 0;
  const [ply, setPly] = useState(total);
  const [flipped, setFlipped] = useState(false);
  const go = useCallback((next: number) => setPly(Math.max(0, Math.min(total, next))), [total]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (event.key === 'ArrowLeft') go(ply - 1);
      else if (event.key === 'ArrowRight') go(ply + 1);
      else if (event.key === 'Home') go(0);
      else if (event.key === 'End') go(total);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, ply, total]);

  if (!parsed) {
    return <EmptyState icon={<FileSearch className="size-4.5" aria-hidden="true" />} title={t.history.notFound} />;
  }
  const frame = parsed.frames[ply]!;
  const base: Color = prefs.orientation === 'white' ? 'w' : data.perspective;
  const orientation: Color = flipped ? (base === 'w' ? 'b' : 'w') : base;

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-3 py-6 sm:px-6 md:py-10 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-8">
      <div className="mx-auto w-full max-w-[min(100%,max(20rem,calc(100dvh-13rem)))]">
        <ZenBoard fen={frame.fen} orientation={orientation} movableColor={null} interactive={false} lastMove={frame.lastMove} checkSquare={frame.checkSquare} />
        <div className="mt-3 flex items-center justify-center gap-1.5" role="toolbar" aria-label={t.history.reviewTitle}>
          <Button variant="secondary" size="icon" onClick={() => go(0)} disabled={ply === 0} aria-label={t.history.first}>
            <ChevronFirst className="size-4.5" aria-hidden="true" />
          </Button>
          <Button variant="secondary" size="icon" onClick={() => go(ply - 1)} disabled={ply === 0} aria-label={t.history.prev}>
            <ChevronLeft className="size-4.5" aria-hidden="true" />
          </Button>
          <span className="min-w-20 text-center text-sm font-medium text-muted tabular" aria-live="polite">
            {ply} / {total}
          </span>
          <Button variant="secondary" size="icon" onClick={() => go(ply + 1)} disabled={ply === total} aria-label={t.history.next}>
            <ChevronRight className="size-4.5" aria-hidden="true" />
          </Button>
          <Button variant="secondary" size="icon" onClick={() => go(total)} disabled={ply === total} aria-label={t.history.last}>
            <ChevronLast className="size-4.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <aside className="flex flex-col gap-4">
        <Card className="p-5">
          <p className="text-sm text-muted">{t.history.reviewTitle}</p>
          <h1 className="mt-2 text-2xl text-ink">
            {data.white} <span className="text-faint">—</span> {data.black}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {data.result ? <span className="font-medium text-ink tabular">{data.result.replaceAll('1/2', '½')}</span> : t.history.inProgress}
            {data.termination ? ` · ${t.game.reasons[data.termination]}` : ''} · {formatDate(data.date)}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <CopyButton text={data.pgn} label={t.game.copyPgn} copiedLabel={t.game.pgnCopied} />
            <Button
              variant="secondary"
              size="sm"
              icon={<Download className="size-4" aria-hidden="true" />}
              onClick={() => downloadText(data.pgn, pgnFilename(data.id, data.date))}
            >
              {t.game.downloadPgn}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setFlipped((f) => !f)}>
              {t.game.flip}
            </Button>
          </div>
        </Card>
        <Card className="flex min-h-0 flex-col">
          <h2 className="border-b border-line px-4 py-3 font-sans text-sm font-medium text-ink">{t.game.moves}</h2>
          <MoveList sans={parsed.sans} currentPly={ply} onSelectPly={go} className="max-h-80 lg:max-h-[min(28rem,50dvh)]" />
        </Card>
        <ButtonLink to="/history" variant="ghost">
          {t.common.back}
        </ButtonLink>
      </aside>
    </div>
  );
}

function OnlineReviewLoader({ id, userId }: { id: string; userId: string }) {
  const t = useT();
  const load = useCallback(() => fetchGame(id), [id]);
  const game = useAsync(load);
  if (game.loading && !game.data) return <LoadingState label={t.common.loading} className="min-h-[60dvh]" />;
  if (!game.data) return <EmptyState className="py-16" title={t.history.notFound} action={<ButtonLink to="/history">{t.common.back}</ButtonLink>} />;
  const g = game.data;
  return (
    <ReviewView
      data={{
        id: g.id,
        pgn: g.pgn,
        white: g.white?.username ?? t.game.white,
        black: g.black?.username ?? t.game.black,
        result: g.result,
        termination: g.termination,
        perspective: colorOf(g, userId) ?? 'w',
        date: g.createdAt,
      }}
    />
  );
}

function OnlineReview({ id }: { id: string }) {
  const t = useT();
  const { status, profile } = useAuth();
  if (status === 'disabled') return <EmptyState title={t.auth.notConfiguredTitle} body={t.auth.notConfiguredBody} className="py-16" />;
  if (status === 'loading' || (status === 'signed-in' && !profile)) return <LoadingState label={t.common.loading} className="min-h-[60dvh]" />;
  if (status !== 'signed-in' || !profile) {
    return (
      <EmptyState
        className="py-16"
        title={t.history.signInForOnline}
        action={<ButtonLink to={`/auth?next=${encodeURIComponent(`/history/online/${id}`)}`}>{t.nav.signIn}</ButtonLink>}
      />
    );
  }
  return <OnlineReviewLoader id={id} userId={profile.id} />;
}

function AiReview({ id }: { id: string }) {
  const t = useT();
  const [record] = useState(() => findAiRecord(id));
  if (!record) return <EmptyState className="py-16" title={t.history.notFound} action={<ButtonLink to="/history">{t.common.back}</ButtonLink>} />;
  const computer = fmt(t.history.vsComputer, { level: t.ai.levels[record.level].name });
  return (
    <ReviewView
      data={{
        id: record.id,
        pgn: record.pgn,
        white: record.playerColor === 'w' ? t.common.you : computer,
        black: record.playerColor === 'b' ? t.common.you : computer,
        result: record.result,
        termination: record.termination,
        perspective: record.playerColor,
        date: record.finishedAt,
      }}
    />
  );
}

export function ReviewPage() {
  const t = useT();
  const { source, id } = useParams();
  if (!id || (source !== 'ai' && source !== 'online')) {
    return <EmptyState className="py-16" title={t.history.notFound} action={<ButtonLink to="/history">{t.common.back}</ButtonLink>} />;
  }
  return source === 'ai' ? <AiReview key={id} id={id} /> : <OnlineReview key={id} id={id} />;
}
