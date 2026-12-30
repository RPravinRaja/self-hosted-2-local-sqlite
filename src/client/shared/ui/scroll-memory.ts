/**
 * Persistent per-page scroll position memory backed by `localStorage`.
 * Keeps an in-memory map for zero-latency route switches and debounces
 * storage writes during active scrolling.
 */

import { normalizePath, ROUTE_PATHS } from '../../router';

export const SCROLL_MEMORY_STORAGE_KEY = 'page-scroll-positions';

const MAX_STORED_PAGES = 50;
const MAX_KEY_LENGTH = 200;
const WRITE_DEBOUNCE_MS = 150;

let cache: Map<string, number> | null = null;
let flushTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

/** Builds a stable storage key per route (and per Settings section). */
export function getPageScrollKey(pathname: string, settingsSection?: string): string {
  const normalized = normalizePath(pathname);
  if (normalized === ROUTE_PATHS.settings && settingsSection) {
    return `${normalized}#${settingsSection}`;
  }
  return normalized;
}

function loadCache(): Map<string, number> {
  if (cache) return cache;

  const map = new Map<string, number>();
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(SCROLL_MEMORY_STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
            if (key.length === 0 || key.length > MAX_KEY_LENGTH || !key.startsWith('/')) continue;
            if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
              map.set(key, Math.round(value));
              if (map.size >= MAX_STORED_PAGES) break;
            }
          }
        }
      }
    } catch {
      // Ignore corrupt or unavailable storage.
    }
  }

  cache = map;
  return map;
}

function persistCache(): void {
  if (!cache || typeof localStorage === 'undefined') return;

  try {
    if (cache.size === 0) {
      localStorage.removeItem(SCROLL_MEMORY_STORAGE_KEY);
      return;
    }

    const payload = Object.create(null) as Record<string, number>;
    for (const [key, value] of cache.entries()) {
      payload[key] = value;
    }
    localStorage.setItem(SCROLL_MEMORY_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function flushPageScroll(): void {
  if (flushTimer !== null) {
    globalThis.clearTimeout(flushTimer);
    flushTimer = null;
  }
  persistCache();
}

export function getSavedPageScroll(key: string): number {
  return loadCache().get(key) ?? 0;
}

export function savePageScroll(key: string, y: number, immediate = false): void {
  const map = loadCache();
  const cleanY = Math.max(0, Math.round(y));

  if (cleanY <= 0) {
    map.delete(key);
  } else {
    // Refresh insertion order so the most recently visited pages are kept first.
    map.delete(key);
    map.set(key, cleanY);

    while (map.size > MAX_STORED_PAGES) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      map.delete(oldestKey);
    }
  }

  if (immediate) {
    flushPageScroll();
    return;
  }

  if (flushTimer !== null) {
    globalThis.clearTimeout(flushTimer);
  }
  flushTimer = globalThis.setTimeout(() => {
    flushTimer = null;
    persistCache();
  }, WRITE_DEBOUNCE_MS);
}

/** Re-reads saved scroll positions from `localStorage` (call after backup import or data clear). */
export function syncPageScrollMemory(): void {
  if (flushTimer !== null) {
    globalThis.clearTimeout(flushTimer);
    flushTimer = null;
  }
  cache = null;
  loadCache();
}
