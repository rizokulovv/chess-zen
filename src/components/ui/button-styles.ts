import { cn } from '@/utils/cn';

export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';

const base =
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap select-none ' +
  'transition-[background-color,color,border-color,box-shadow,transform] duration-150 ease-out ' +
  'active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 motion-reduce:transition-none motion-reduce:active:scale-100';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-bg shadow-soft hover:bg-ink/88',
  accent: 'bg-accent text-on-accent shadow-soft hover:brightness-90',
  secondary: 'border border-line bg-surface text-ink hover:border-faint/60 hover:bg-surface-2',
  ghost: 'text-muted hover:bg-surface-2 hover:text-ink',
  danger: 'bg-danger-soft text-danger hover:bg-danger hover:text-surface',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-sm',
  md: 'h-11 px-5 text-sm',
  lg: 'h-13 px-7 text-base',
  icon: 'size-11 p-0',
  'icon-sm': 'size-9 p-0',
};

/** Position utilities a caller may pass; any of them replaces the default `relative`. */
const POSITION_CLASS = /(?:^|\s)(?:absolute|fixed|sticky|static)(?:\s|$)/;

export function buttonClasses(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra?: string): string {
  // `cn` only concatenates, so two position utilities would both be emitted and the
  // stylesheet order (not the caller) would decide which wins.
  const position = extra && POSITION_CLASS.test(extra) ? '' : 'relative';
  return cn(position, base, variants[variant], sizes[size], extra);
}
