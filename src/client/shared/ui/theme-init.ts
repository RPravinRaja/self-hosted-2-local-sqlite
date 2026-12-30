/**
 * Runtime theme-mode controller (`'system' | 'light' | 'dark'`) paired with
 * `public/theme-boot.js` and `./color-tokens`.
 *
 * Manages `<html>` `.light`/`.dark` classes, `<meta name="theme-color">` tags,
 * OS `prefers-color-scheme` changes, cross-tab `storage` sync, and same-tab
 * subscribers. SSR-safe across all exported functions.
 */

import { COLORS_STORAGE_KEY, getEffectiveCanvas, syncThemeColors } from './color-tokens';

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

/** `localStorage` key shared with `public/theme-boot.js`. */
export const THEME_STORAGE_KEY = 'theme-mode';

type ThemeListener = (mode: ThemeMode) => void;

let initialized = false;
const themeListeners = new Set<ThemeListener>();

function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

function getSystemDark(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

function notifyThemeListeners(mode: ThemeMode): void {
  for (const listener of themeListeners) {
    listener(mode);
  }
}

/**
 * Resolves `'system'` against OS `prefers-color-scheme`; returns `'light'` or `'dark'` as-is.
 *
 * @example
 * resolveTheme('system') // 'dark' when OS dark mode is active
 */
export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  return mode === 'dark' || (mode === 'system' && getSystemDark()) ? 'dark' : 'light';
}

/** Reads the persisted {@link ThemeMode}, defaulting to `'system'` if unset, invalid, or blocked. */
export function getStoredTheme(): ThemeMode {
  if (typeof localStorage === 'undefined') return 'system';

  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeMode(saved) ? saved : 'system';
  } catch {
    return 'system';
  }
}

/**
 * Syncs `<meta name="theme-color">` tags with the effective `--canvas` color so
 * mobile browser chrome and PWA titlebars match the active theme.
 */
export function syncThemeColor(mode: ThemeMode = getStoredTheme()): void {
  if (typeof document === 'undefined') return;

  const lightCanvas = getEffectiveCanvas('light');
  const darkCanvas = getEffectiveCanvas('dark');
  const activeCanvas = resolveTheme(mode) === 'dark' ? darkCanvas : lightCanvas;

  const lightMeta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"][media="(prefers-color-scheme: light)"]',
  );
  const darkMeta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"][media="(prefers-color-scheme: dark)"]',
  );

  if (lightMeta && darkMeta) {
    lightMeta.content = mode === 'system' ? lightCanvas : activeCanvas;
    darkMeta.content = mode === 'system' ? darkCanvas : activeCanvas;
    return;
  }

  const singleMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (singleMeta) {
    singleMeta.content = activeCanvas;
  }
}

/**
 * Applies `.dark`/`.light` classes to `<html>`, syncs custom color tokens and
 * theme-color `<meta>` tags, and notifies all same-tab {@link subscribeTheme} listeners.
 */
export function applyTheme(mode: ThemeMode): void {
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    const resolved = resolveTheme(mode);

    root.classList.toggle('dark', resolved === 'dark');
    root.classList.toggle('light', resolved === 'light');

    if (
      typeof window !== 'undefined' &&
      typeof window.getComputedStyle === 'function' &&
      window.getComputedStyle(root).getPropertyValue('--canvas').trim() !== ''
    ) {
      root.style.removeProperty('background-color');
      root.style.removeProperty('color-scheme');
    }

    syncThemeColors(resolved);
    syncThemeColor(mode);
  }

  notifyThemeListeners(mode);
}

/**
 * Persists a {@link ThemeMode} (removing the key for `'system'`) and applies it immediately.
 *
 * @example
 * setTheme('dark');
 */
export function setTheme(mode: ThemeMode): void {
  if (typeof localStorage !== 'undefined') {
    try {
      if (mode === 'system') {
        localStorage.removeItem(THEME_STORAGE_KEY);
      } else {
        localStorage.setItem(THEME_STORAGE_KEY, mode);
      }
    } catch {
      // Ignore storage quota or private-mode errors.
    }
  }

  applyTheme(mode);
}

/**
 * Subscribes to same-tab and cross-tab theme-mode changes so multiple UI
 * controls stay synchronized without a reload.
 *
 * @returns Cleanup function that unsubscribes the listener.
 */
export function subscribeTheme(listener: ThemeListener): () => void {
  themeListeners.add(listener);
  return () => {
    themeListeners.delete(listener);
  };
}

/**
 * Idempotent startup hook: hydrates the active theme and attaches OS
 * `prefers-color-scheme` and cross-tab `storage` listeners.
 */
export function initTheme(): void {
  if (initialized || typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  initialized = true;

  applyTheme(getStoredTheme());

  if (typeof window.matchMedia === 'function') {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    mediaQuery.addEventListener('change', () => {
      if (getStoredTheme() === 'system') {
        applyTheme('system');
      }
    });
  }

  window.addEventListener('storage', (event) => {
    if (event.key === null || event.key === THEME_STORAGE_KEY || event.key === COLORS_STORAGE_KEY) {
      applyTheme(getStoredTheme());
    }
  });
}
