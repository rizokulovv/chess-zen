import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Info, Play, RotateCcw } from 'lucide-react';
import { createAiGame, type ColorChoice } from '@/features/ai/ai-game';
import { loadCurrentAiGame, saveCurrentAiGame } from '@/features/ai/ai-storage';
import { fmt, useT } from '@/i18n';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { AI_LEVEL_IDS, type AiLevel } from '@/types/domain';
import { readJson, randomId, writeJson } from '@/utils/storage';
import { cn } from '@/utils/cn';

const SETUP_KEY = 'chesszen:ai-setup';

function loadSetup(): { level: AiLevel; color: ColorChoice } {
  const raw = readJson<{ level?: string; color?: string }>(SETUP_KEY, {});
  const level = AI_LEVEL_IDS.includes(raw.level as AiLevel) ? (raw.level as AiLevel) : 'easy';
  const color: ColorChoice = raw.color === 'w' || raw.color === 'b' || raw.color === 'random' ? raw.color : 'w';
  return { level, color };
}

/** Five dots showing relative strength. */
function StrengthDots({ value }: { value: number }) {
  return (
    <span className="flex gap-1" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className={cn('size-1.5 rounded-full', i <= value ? 'bg-accent' : 'bg-line')} />
      ))}
    </span>
  );
}

export function AiSetupPage() {
  const t = useT();
  const navigate = useNavigate();
  const [setup, setSetup] = useState(loadSetup);
  const [saved] = useState(loadCurrentAiGame);

  const update = (next: Partial<typeof setup>) => {
    const merged = { ...setup, ...next };
    setSetup(merged);
    writeJson(SETUP_KEY, merged);
  };

  const start = () => {
    const game = createAiGame(setup.level, setup.color, { id: randomId(), now: new Date(), random: Math.random });
    saveCurrentAiGame(game);
    navigate('/play/ai/game');
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 md:py-16">
      <h1 className="text-4xl text-ink sm:text-5xl">{t.ai.setupTitle}</h1>
      <p className="mt-3 text-lg text-muted">{t.ai.setupSubtitle}</p>

      {saved && saved.sans.length > 0 && (
        <div className="mt-8 flex flex-col gap-4 rounded-2xl border border-accent/40 bg-accent-soft/50 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium text-ink">{t.dashboard.continueGame}</p>
            <p className="text-sm text-muted">
              {t.ai.levels[saved.level].name} · {saved.playerColor === 'w' ? t.game.white : t.game.black} ·{' '}
              {fmt(t.history.movesCount, { n: Math.ceil(saved.sans.length / 2) })}
            </p>
          </div>
          <Button variant="accent" onClick={() => navigate('/play/ai/game')} icon={<RotateCcw className="size-4" aria-hidden="true" />}>
            {t.dashboard.continueGame}
          </Button>
        </div>
      )}

      <fieldset className="mt-10">
        <legend className="mb-3 text-sm font-medium text-ink">{t.ai.levelLabel}</legend>
        <div className="grid gap-2.5">
          {AI_LEVEL_IDS.map((level, index) => {
            const checked = setup.level === level;
            return (
              <label
                key={level}
                className={cn(
                  'flex cursor-pointer items-center gap-4 rounded-2xl border p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent motion-reduce:transition-none',
                  checked ? 'border-accent bg-accent-soft/60' : 'border-line bg-surface hover:border-faint/60',
                )}
              >
                <input
                  type="radio"
                  name="level"
                  value={level}
                  checked={checked}
                  onChange={() => update({ level })}
                  className="sr-only"
                />
                <span
                  className={cn(
                    'flex size-5 shrink-0 items-center justify-center rounded-full border-2',
                    checked ? 'border-accent' : 'border-line',
                  )}
                  aria-hidden="true"
                >
                  {checked && <span className="size-2.5 rounded-full bg-accent" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-3">
                    <span className="font-medium text-ink">{t.ai.levels[level].name}</span>
                    <StrengthDots value={index} />
                  </span>
                  <span className="mt-0.5 block text-sm text-muted">{t.ai.levels[level].body}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <Segmented
        className="mt-8"
        label={t.ai.colorLabel}
        value={setup.color}
        onChange={(color) => update({ color })}
        options={[
          { value: 'w', label: t.game.white },
          { value: 'random', label: t.game.random },
          { value: 'b', label: t.game.black },
        ]}
      />

      <p className="mt-6 flex gap-2 text-sm leading-relaxed text-faint">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t.ai.strengthNote}
      </p>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button size="lg" onClick={start} icon={<Play className="size-4.5" aria-hidden="true" />}>
          {t.ai.start}
        </Button>
        <span className="text-sm text-muted">{t.ai.relaxMode}</span>
      </div>
    </div>
  );
}
