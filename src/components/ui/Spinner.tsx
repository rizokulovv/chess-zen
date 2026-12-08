import { useT } from '@/i18n';
import { cn } from '@/utils/cn';

/** Decorative spinner; pair it with visible or sr-only text for screen readers. */
export function Spinner({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn('size-5 animate-spin motion-reduce:animate-[spin_2.4s_linear_infinite]', className)}
    >
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeOpacity="0.18" strokeWidth="2.5" />
      <path d="M21.5 12a9.5 9.5 0 0 0-9.5-9.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

/** Centered loading state with an accessible label. */
export function LoadingState({ label, className }: { label: string; className?: string }) {
  return (
    <div role="status" className={cn('flex flex-col items-center justify-center gap-3 py-16 text-muted', className)}>
      <Spinner className="size-6 text-accent" />
      <span className="text-sm">{label}</span>
    </div>
  );
}

/** Full-height loader used while a lazily loaded page is fetched. */
export function PageLoader() {
  const t = useT();
  return <LoadingState label={t.common.loading} className="min-h-[60dvh]" />;
}
