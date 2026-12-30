/**
 * Zero-dependency toast notification store using plain pub/sub.
 * Supports auto-dismiss, tone styling, and optional action buttons (e.g. PWA reload).
 */

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastAction {
  readonly label: string;
  readonly onClick: () => void;
}

export interface ToastItem {
  readonly id: string;
  readonly message: string;
  readonly tone: ToastTone;
  readonly durationMs: number;
  readonly action?: ToastAction;
}

export interface ShowToastOptions {
  readonly id?: string;
  readonly tone?: ToastTone;
  /** Set to `0` for a persistent toast that stays until dismissed. */
  readonly durationMs?: number;
  readonly action?: ToastAction;
}

type ToastListener = (items: readonly ToastItem[]) => void;

const DEFAULT_DURATION_MS = 3500;
const MAX_VISIBLE_TOASTS = 3;

let toasts: ToastItem[] = [];
let seq = 0;
const listeners = new Set<ToastListener>();
const timers = new Map<string, ReturnType<typeof globalThis.setTimeout>>();

function emit(): void {
  const snapshot = toasts.slice();
  for (const listener of listeners) {
    listener(snapshot);
  }
}

function clearTimer(id: string): void {
  const timer = timers.get(id);
  if (timer !== undefined) {
    globalThis.clearTimeout(timer);
    timers.delete(id);
  }
}

export function getToasts(): readonly ToastItem[] {
  return toasts.slice();
}

export function dismissToast(id: string): void {
  clearTimer(id);
  const next = toasts.filter((item) => item.id !== id);
  if (next.length === toasts.length) return;
  toasts = next;
  emit();
}

export function clearToasts(): void {
  for (const id of timers.keys()) {
    clearTimer(id);
  }
  if (toasts.length === 0) return;
  toasts = [];
  emit();
}

export function showToast(message: string, options: ShowToastOptions = {}): string {
  const id = options.id ?? `toast-${++seq}`;
  const durationMs = options.durationMs ?? DEFAULT_DURATION_MS;
  const item: ToastItem = {
    id,
    message,
    tone: options.tone ?? 'info',
    durationMs,
    action: options.action,
  };

  clearTimer(id);
  const withoutDuplicate = toasts.filter((existing) => existing.id !== id);
  toasts = [...withoutDuplicate, item];

  while (toasts.length > MAX_VISIBLE_TOASTS) {
    const evicted = toasts.shift();
    if (evicted) clearTimer(evicted.id);
  }

  if (durationMs > 0) {
    const timer = globalThis.setTimeout(() => {
      dismissToast(id);
    }, durationMs);
    timers.set(id, timer);
  }

  emit();
  return id;
}

export function subscribeToasts(listener: ToastListener): () => void {
  listeners.add(listener);
  listener(getToasts());
  return () => {
    listeners.delete(listener);
  };
}
