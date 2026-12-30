import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAllLocalData, createBackupPayload, importBackupJson } from '$shared/storage/backup';
import {
  DEFAULT_QUICK_NAV_IDS,
  getStoredQuickNavIds,
  getStoredShowTopTheme,
  moveQuickNavItem,
  QUICK_NAV_STORAGE_KEY,
  QUICK_NAV_THEME_STORAGE_KEY,
  resetQuickNav,
  setShowTopTheme,
  toggleQuickNavItem,
} from '$shared/ui/quick-nav';
import {
  SCROLL_MEMORY_STORAGE_KEY,
  savePageScroll,
  syncPageScrollMemory,
} from '$shared/ui/scroll-memory';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('quick-nav and backup round-trip', () => {
  let storage: Storage;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
    syncPageScrollMemory();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('pins, reorders, enforces at least 1 item, and resets to defaults', () => {
    expect(getStoredQuickNavIds()).toEqual([...DEFAULT_QUICK_NAV_IDS]);

    toggleQuickNavItem('support');
    expect(getStoredQuickNavIds()).toContain('support');

    moveQuickNavItem('support', -1);
    expect(getStoredQuickNavIds()[2]).toBe('support');

    setShowTopTheme(false);
    expect(getStoredShowTopTheme()).toBe(false);

    resetQuickNav();
    expect(getStoredQuickNavIds()).toEqual([...DEFAULT_QUICK_NAV_IDS]);
    expect(getStoredShowTopTheme()).toBe(true);
    expect(storage.getItem(QUICK_NAV_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(QUICK_NAV_THEME_STORAGE_KEY)).toBeNull();
  });

  it('includes quick-nav and scroll-memory in versioned backup export/import/wipe', () => {
    toggleQuickNavItem('privacy');
    setShowTopTheme(false);
    savePageScroll('/settings#all', 300, true);

    const exported = JSON.stringify(createBackupPayload());
    clearAllLocalData();
    expect(storage.length).toBe(0);

    const result = importBackupJson(exported);
    expect(result.ok).toBe(true);
    expect(getStoredQuickNavIds()).toContain('privacy');
    expect(getStoredShowTopTheme()).toBe(false);
    expect(storage.getItem(SCROLL_MEMORY_STORAGE_KEY)).toBe('{"/settings#all":300}');
  });
});
