import { useId, useState, type FormEvent } from 'react';
import { Chess } from 'chess.js';
import { Keyboard } from 'lucide-react';
import { parseUserMove } from '@/lib/chess/game-utils';
import { fmt, useT } from '@/i18n';
import type { PromotionPiece } from '@/types/domain';

function safeParse(fen: string, text: string) {
  try {
    return parseUserMove(new Chess(fen), text);
  } catch {
    return null;
  }
}

/**
 * Text entry for moves ("e4", "Nf3", "O-O", "e7e8q") so the game is fully
 * playable with a keyboard or screen reader.
 */
export function KeyboardMoveInput({
  fen,
  disabled,
  onMove,
}: {
  fen: string;
  disabled: boolean;
  onMove: (move: { from: string; to: string; promotion?: PromotionPiece }) => boolean;
}) {
  const t = useT();
  const id = useId();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = value.trim();
    if (!text || disabled) return;
    const move = safeParse(fen, text);
    if (!move || !onMove(move)) {
      setError(fmt(t.game.keyboardInvalid, { move: text }));
      return;
    }
    setValue('');
    setError(null);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <label htmlFor={id} className="flex items-center gap-1.5 text-xs font-medium text-muted">
        <Keyboard className="size-4" aria-hidden="true" />
        {t.game.keyboardLabel}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          disabled={disabled}
          placeholder={t.game.keyboardPlaceholder}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={disabled || !value.trim()}
          className="h-10 rounded-xl bg-surface-2 px-3.5 text-sm font-medium text-ink transition-colors hover:bg-line disabled:opacity-45"
        >
          {t.game.keyboardSubmit}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
