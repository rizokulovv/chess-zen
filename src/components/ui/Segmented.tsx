import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/utils/cn';

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  description?: string;
}

/**
 * Radio group rendered as a segmented control. Arrow keys move the selection
 * (WAI-ARIA radio group pattern) and only the checked item is tabbable.
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
  hideLabel = false,
}: {
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  className?: string;
  hideLabel?: boolean;
}) {
  const id = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = (index + delta + options.length) % options.length;
    onChange(options[next]!.value);
    refs.current[next]?.focus();
  };

  return (
    <div className={className}>
      <span id={`${id}-label`} className={cn('mb-2 block text-sm font-medium text-ink', hideLabel && 'sr-only')}>
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={`${id}-label`}
        className="inline-flex w-full flex-wrap gap-1 rounded-2xl border border-line bg-surface-2/70 p-1"
      >
        {options.map((option, index) => {
          const checked = option.value === value;
          return (
            <button
              key={option.value}
              ref={(el) => {
                refs.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              onClick={() => onChange(option.value)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                'min-h-10 flex-1 rounded-xl px-3 py-2 text-sm font-medium transition-colors motion-reduce:transition-none',
                // Dark surfaces get lighter as they rise, so the checked item steps up
                // from the track instead of sinking below it.
                checked ? 'bg-surface text-ink shadow-soft ring-1 ring-line dark:bg-ink/12 dark:shadow-none' : 'text-muted hover:text-ink',
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
