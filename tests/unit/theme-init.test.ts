import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

function createFakeDom(initialDark: boolean) {
  const classes = new Set<string>();
  const styleProps = new Map<string, string>();
  const lightMeta = { content: '#fafafa' };
  const darkMeta = { content: '#101010' };
  const windowListeners = new Map<string, Set<(event: unknown) => void>>();
  const mediaListeners = new Set<() => void>();
  let matchesDark = initialDark;

  const doc = {
    documentElement: {
      classList: {
        toggle(name: string, force?: boolean) {
          if (force === undefined) {
            if (classes.has(name)) {
              classes.delete(name);
              return false;
            }
            classes.add(name);
            return true;
          }
          if (force) classes.add(name);
          else classes.delete(name);
          return force;
        },
        contains(name: string) {
          return classes.has(name);
        },
      },
      style: {
        setProperty(prop: string, value: string) {
          styleProps.set(prop, value);
        },
        removeProperty(prop: string) {
          styleProps.delete(prop);
        },
      },
    },
    querySelector(selector: string) {
      if (selector.includes('prefers-color-scheme: light')) return lightMeta;
      if (selector.includes('prefers-color-scheme: dark')) return darkMeta;
      return null;
    },
  };

  const win = {
    matchMedia() {
      return {
        get matches() {
          return matchesDark;
        },
        addEventListener(_type: string, listener: () => void) {
          mediaListeners.add(listener);
        },
      };
    },
    getComputedStyle() {
      return {
        getPropertyValue(prop: string) {
          return prop === '--canvas' ? '#fafafa' : '';
        },
      };
    },
    addEventListener(type: string, listener: (event: unknown) => void) {
      let set = windowListeners.get(type);
      if (!set) {
        set = new Set();
        windowListeners.set(type, set);
      }
      set.add(listener);
    },
  };

  return {
    win,
    doc,
    classes,
    lightMeta,
    darkMeta,
    setSystemDark(next: boolean) {
      matchesDark = next;
      for (const listener of mediaListeners) {
        listener();
      }
    },
    emitStorage(key: string | null) {
      for (const listener of windowListeners.get('storage') ?? []) {
        listener({ key });
      }
    },
  };
}

describe('theme-init', () => {
  let storage: Storage;

  beforeEach(() => {
    vi.resetModules();
    storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persists explicit modes, removes storage key for system, and updates classes + theme-color', async () => {
    const dom = createFakeDom(false);
    vi.stubGlobal('window', dom.win);
    vi.stubGlobal('document', dom.doc);

    const { getStoredTheme, setTheme, subscribeTheme, THEME_STORAGE_KEY } = await import(
      '$shared/ui/theme-init'
    );

    const seen: string[] = [];
    const unsubscribe = subscribeTheme((mode) => seen.push(mode));

    expect(getStoredTheme()).toBe('system');

    setTheme('dark');
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(dom.classes.has('dark')).toBe(true);
    expect(dom.classes.has('light')).toBe(false);
    expect(dom.lightMeta.content).toBe('#101010');
    expect(dom.darkMeta.content).toBe('#101010');

    setTheme('system');
    expect(storage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(dom.classes.has('light')).toBe(true);
    expect(dom.lightMeta.content).toBe('#fafafa');
    expect(dom.darkMeta.content).toBe('#101010');

    expect(seen).toEqual(['dark', 'system']);
    unsubscribe();
  });

  it('reacts to OS prefers-color-scheme changes in system mode and cross-tab storage updates', async () => {
    const dom = createFakeDom(false);
    vi.stubGlobal('window', dom.win);
    vi.stubGlobal('document', dom.doc);

    const { initTheme, THEME_STORAGE_KEY } = await import('$shared/ui/theme-init');

    initTheme();
    expect(dom.classes.has('light')).toBe(true);

    dom.setSystemDark(true);
    expect(dom.classes.has('dark')).toBe(true);

    storage.setItem(THEME_STORAGE_KEY, 'light');
    dom.emitStorage(THEME_STORAGE_KEY);
    expect(dom.classes.has('light')).toBe(true);

    // Explicit mode ignores OS changes until switched back to system.
    dom.setSystemDark(true);
    expect(dom.classes.has('light')).toBe(true);
  });
});
