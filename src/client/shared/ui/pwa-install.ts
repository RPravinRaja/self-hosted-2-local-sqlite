/**
 * Workbox / `vite-plugin-pwa` service-worker update controller and
 * `beforeinstallprompt` PWA installation manager.
 *
 * Polls for updates hourly and on tab visibility changes (throttled to a
 * 5-minute minimum gap), reports offline-ready & registration errors, and
 * captures install prompts for in-app "Install App" UI.
 */

import { registerSW } from 'virtual:pwa-register';
import { trackError } from '../telemetry';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: readonly string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

interface StandaloneNavigator extends Navigator {
  readonly standalone?: boolean;
}

export interface PwaInstallState {
  readonly canInstall: boolean;
  readonly installed: boolean;
}

const UPDATE_INTERVAL_MS = 60 * 60 * 1000;
const MIN_CHECK_GAP_MS = 5 * 60 * 1000;

let initialized = false;
let updateAvailable = false;
let offlineReady = false;
let updateServiceWorker: ((reloadPage?: boolean) => Promise<void>) | null = null;
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedFlag = false;

const updateListeners = new Set<() => void>();
const offlineReadyListeners = new Set<() => void>();
const installListeners = new Set<(state: PwaInstallState) => void>();

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as StandaloneNavigator;
  if (nav.standalone === true) return true;
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches
  );
}

function getInstallState(): PwaInstallState {
  const installed = installedFlag || detectStandalone();
  return {
    canInstall: !installed && deferredPrompt !== null,
    installed,
  };
}

function notifyInstallListeners(): void {
  const state = getInstallState();
  for (const listener of installListeners) {
    listener(state);
  }
}

/** Returns `true` once a newer service worker is installed and waiting to activate. */
export function isPwaUpdateAvailable(): boolean {
  return updateAvailable;
}

/** Returns `true` once the app precache has finished installing for offline use. */
export function isPwaOfflineReady(): boolean {
  return offlineReady;
}

/**
 * Returns `true` when the browser has provided a deferred PWA install prompt.
 *
 * @public
 */
export function canInstallPwa(): boolean {
  return getInstallState().canInstall;
}

/**
 * Returns `true` when running as an installed standalone PWA.
 *
 * @public
 */
export function isPwaInstalled(): boolean {
  return getInstallState().installed;
}

/**
 * Subscribes to be notified when a waiting PWA update becomes available.
 *
 * @returns Cleanup function that unsubscribes the listener.
 */
export function subscribePwaUpdate(listener: () => void): () => void {
  updateListeners.add(listener);
  return () => {
    updateListeners.delete(listener);
  };
}

/**
 * Subscribes to be notified when the service worker finishes precaching for offline use.
 *
 * @returns Cleanup function that unsubscribes the listener.
 */
export function subscribePwaOfflineReady(listener: () => void): () => void {
  offlineReadyListeners.add(listener);
  return () => {
    offlineReadyListeners.delete(listener);
  };
}

/**
 * Subscribes to PWA installability / installed state changes and invokes immediately.
 *
 * @returns Cleanup function that unsubscribes the listener.
 */
export function subscribePwaInstall(listener: (state: PwaInstallState) => void): () => void {
  installListeners.add(listener);
  listener(getInstallState());
  return () => {
    installListeners.delete(listener);
  };
}

/** Triggers the browser's native PWA install dialog if available. */
export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const promptEvent = deferredPrompt;
  if (!promptEvent) return 'unavailable';

  deferredPrompt = null;
  notifyInstallListeners();

  try {
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      installedFlag = true;
      notifyInstallListeners();
    }
    return outcome;
  } catch {
    return 'dismissed';
  }
}

/** Activates the waiting service worker and reloads the page (falls back to hard reload if unregistered). */
export async function applyPwaUpdate(): Promise<void> {
  if (!updateServiceWorker) {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
    return;
  }
  await updateServiceWorker(true);
}

/** Idempotent startup hook: registers the service worker, install-prompt capture, and update polling. */
export function initPwaAutoUpdate(): void {
  if (initialized || typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  initialized = true;
  installedFlag = detectStandalone();

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notifyInstallListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedFlag = true;
    notifyInstallListeners();
  });

  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  updateServiceWorker = registerSW({
    immediate: true,
    onNeedRefresh() {
      updateAvailable = true;
      for (const listener of updateListeners) {
        listener();
      }
    },
    onOfflineReady() {
      offlineReady = true;
      for (const listener of offlineReadyListeners) {
        listener();
      }
    },
    onRegisterError(error) {
      trackError('pwa_sw_register', error);
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;

      let lastChecked = Date.now();

      const checkForUpdate = async (): Promise<void> => {
        if (
          document.visibilityState !== 'visible' ||
          registration.installing ||
          !navigator.onLine
        ) {
          return;
        }
        const now = Date.now();
        if (now - lastChecked < MIN_CHECK_GAP_MS) return;
        lastChecked = now;

        try {
          await registration.update();
        } catch {
          // Offline or transient network error; retry on the next cycle.
        }
      };

      globalThis.setInterval(() => {
        void checkForUpdate();
      }, UPDATE_INTERVAL_MS);

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void checkForUpdate();
        }
      });
    },
  });
}
