import { createContext, useContext } from 'react';

export type ToastTone = 'info' | 'success' | 'error' | 'warn';

export interface ToastOptions {
  tone?: ToastTone;
  title: string;
  body?: string;
  /** Milliseconds before auto-dismiss; 0 keeps the toast until closed. */
  durationMs?: number;
  action?: { label: string; onClick: () => void };
  /** Re-using an id replaces the existing toast instead of stacking a duplicate. */
  id?: string;
}

export interface ToastApi {
  show: (options: ToastOptions) => string;
  success: (title: string, body?: string) => string;
  error: (title: string, body?: string) => string;
  info: (title: string, body?: string) => string;
  dismiss: (id: string) => void;
}

export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
