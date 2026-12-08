import { cn } from '@/utils/cn';

/** Chess Zen mark: an open ensō circle cradling a minimal pawn. Original artwork. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={cn('size-8', className)}>
      <rect width="48" height="48" rx="13" className="fill-ink" />
      <path
        d="M35.6 15.2A14 14 0 1 0 37.4 28"
        fill="none"
        className="stroke-accent"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <g className="fill-bg">
        <circle cx="24" cy="17.6" r="4.1" />
        <path d="M20.4 23.4h7.2l1.5 8.6h-10.2z" />
        <rect x="16.6" y="32" width="14.8" height="3.4" rx="1.7" />
      </g>
    </svg>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      {!compact && (
        <span className="font-display text-[1.28rem] font-medium tracking-[-0.02em] text-ink">
          Chess <span className="italic text-accent">Zen</span>
        </span>
      )}
    </span>
  );
}
