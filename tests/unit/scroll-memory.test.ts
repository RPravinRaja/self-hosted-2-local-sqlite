import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getPageScrollKey,
  getSavedPageScroll,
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

describe('scroll-memory', () => {
  let storage: Storage;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
    syncPageScrollMemory();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds stable keys per route and Settings section', () => {
    expect(getPageScrollKey('/workspace/')).toBe('/workspace');
    expect(getPageScrollKey('/settings', 'colors')).toBe('/settings#colors');
    expect(getPageScrollKey('/', 'colors')).toBe('/');
  });

  it('persists, restores, and removes reset scroll offsets', () => {
    const key = getPageScrollKey('/settings', 'all');
    savePageScroll(key, 420, true);
    expect(getSavedPageScroll(key)).toBe(420);

    syncPageScrollMemory();
    expect(getSavedPageScroll(key)).toBe(420);

    savePageScroll(key, 0, true);
    expect(getSavedPageScroll(key)).toBe(0);
    expect(storage.getItem(SCROLL_MEMORY_STORAGE_KEY)).toBeNull();
  });

  it('caps stored entries at 50 using LRU order', () => {
    for (let i = 1; i <= 55; i += 1) {
      savePageScroll(`/page-${i}`, i * 10, true);
    }
    expect(getSavedPageScroll('/page-1')).toBe(0);
    expect(getSavedPageScroll('/page-5')).toBe(0);
    expect(getSavedPageScroll('/page-6')).toBe(60);
    expect(getSavedPageScroll('/page-55')).toBe(550);
  });
});
