import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import { useT } from '@/i18n';
import { randomId } from '@/utils/storage';
import { cn } from '@/utils/cn';
import { ToastContext, type ToastApi, type ToastOptions, type ToastTone } from './toast-context';

interface ToastItem extends Required<Pick<ToastOptions, 'title' | 'tone' | 'durationMs'>> {
  id: string;
  body?: string;
  action?: ToastOptions['action'];
}

const MAX_VISIBLE = 4;

const icons: Record<ToastTone, ReactNode> = {
  info: <Info className="size-4.5 text-muted" aria-hidden="true" />,
  success: <CircleCheck className="size-4.5 text-accent" aria-hidden="true" />,
  warn: <TriangleAlert className="size-4.5 text-warn" aria-hidden="true" />,
  error: <CircleAlert className="size-4.5 text-danger" aria-hidden="true" />,
};

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: string) => void }) {
  const t = useT();
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (toast.durationMs <= 0 || paused) return;
    const timer = setTimeout(() => onDismiss(toast.id), toast.durationMs);
    return () => clearTimeout(timer);
  }, [toast.id, toast.durationMs, paused, onDismiss]);

  return (
    <li
      role={toast.tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto flex w-full animate-slide-in items-start gap-3 rounded-2xl border border-line bg-surface/95 p-3.5 pr-2.5 shadow-lift backdrop-blur motion-reduce:animate-none"
    >
      <span className="mt-0.5">{icons[toast.tone]}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-ink">{toast.title}</p>
        {toast.body && <p className="mt-0.5 text-sm leading-snug text-muted">{toast.body}</p>}
        {toast.action && (
          <button
            type="button"
            className="mt-2 text-sm font-medium text-accent hover:text-accent-strong"
            onClick={() => {
              toast.action?.onClick();
              onDismiss(toast.id);
            }}
          >
            {toast.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        className="rounded-full p-1 text-faint transition-colors hover:bg-surface-2 hover:text-ink"
        aria-label={t.common.close}
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </li>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: string) => {
    setToasts((list) => list.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback((options: ToastOptions) => {
    counter.current += 1;
    const id = options.id ?? `${randomId()}-${counter.current}`;
    const item: ToastItem = {
      id,
      title: options.title,
      body: options.body,
      tone: options.tone ?? 'info',
      durationMs: options.durationMs ?? (options.tone === 'error' ? 6500 : 4200),
      action: options.action,
    };
    setToasts((list) => [...list.filter((toast) => toast.id !== id), item].slice(-MAX_VISIBLE));
    return id;
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      show,
      dismiss,
      success: (title, body) => show({ title, body, tone: 'success' }),
      error: (title, body) => show({ title, body, tone: 'error' }),
      info: (title, body) => show({ title, body, tone: 'info' }),
    }),
    [show, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ol
        aria-live="polite"
        className={cn(
          'pointer-events-none fixed inset-x-3 top-3 z-[60] flex flex-col gap-2.5',
          'sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-5 sm:w-[23rem]',
        )}
      >
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </ol>
    </ToastContext.Provider>
  );
}
