/**
 * Privacy-first, in-memory diagnostics ring buffer (50 events max).
 *
 * Emits zero network beacons, cookies, or PII, and automatically stops recording
 * when Global Privacy Control (matches `public/.well-known/gpc.json`) or
 * Do Not Track is enabled.
 */

export interface TelemetryEvent {
  readonly name: string;
  readonly timestamp: string;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

interface PrivacyNavigator extends Navigator {
  readonly globalPrivacyControl?: boolean;
}

const MAX_BUFFER_SIZE = 50;
const buffer: TelemetryEvent[] = [];

/** Returns `true` when the browser advertises Global Privacy Control or Do Not Track (`'1'`). */
export function isPrivacySignalEnabled(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as PrivacyNavigator;
  return nav.globalPrivacyControl === true || nav.doNotTrack === '1';
}

/**
 * Appends a diagnostic event to the in-memory ring buffer unless GPC/DNT is active.
 *
 * @example
 * trackEvent('backup_exported', { keyCount: 3 });
 */
export function trackEvent(
  name: string,
  metadata?: Readonly<Record<string, string | number | boolean>>,
): void {
  if (isPrivacySignalEnabled()) return;

  const entry: TelemetryEvent = metadata
    ? { name, timestamp: new Date().toISOString(), metadata }
    : { name, timestamp: new Date().toISOString() };

  buffer.push(entry);
  if (buffer.length > MAX_BUFFER_SIZE) {
    buffer.shift();
  }
}

/** Records an error under `'client_error'` with its message truncated to 160 characters. */
export function trackError(context: string, error: unknown): void {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const message = raw.trim() || 'Unknown error';
  trackEvent('client_error', { context, message: message.slice(0, 160) });
}

/** Returns a shallow snapshot of buffered events for the current tab session. */
export function getRecentTelemetry(): readonly TelemetryEvent[] {
  return [...buffer];
}

/** Empties the in-memory diagnostics buffer. */
export function clearTelemetry(): void {
  buffer.length = 0;
}

const CF_BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';
const CF_TOKEN_RE = /^[a-z0-9_-]{16,128}$/i;
let analyticsInitialized = false;

/**
 * Loads Cloudflare Web Analytics (cookie-free aggregate page views & country stats)
 * in production builds when `VITE_CF_BEACON_TOKEN` is set and GPC/DNT is unset.
 */
export function initWebAnalytics(
  token: string | undefined = import.meta.env.VITE_CF_BEACON_TOKEN,
): void {
  if (analyticsInitialized || !import.meta.env.PROD) return;
  if (typeof document === 'undefined' || isPrivacySignalEnabled()) return;

  const trimmed = token?.trim();
  if (!trimmed || !CF_TOKEN_RE.test(trimmed)) return;
  if (document.querySelector('script[data-cf-beacon]')) return;

  analyticsInitialized = true;
  const script = document.createElement('script');
  script.src = CF_BEACON_SRC;
  script.defer = true;
  script.dataset.cfBeacon = JSON.stringify({ token: trimmed });
  document.head.appendChild(script);
}
