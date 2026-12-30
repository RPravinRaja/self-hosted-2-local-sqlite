import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { matchRoute, navigate, normalizePath } from '$client/router';
import {
  clearAllLocalData,
  createBackupPayload,
  importBackupFile,
  importBackupJson,
  MAX_NOTES_LENGTH,
  WORKSPACE_STORAGE_KEY,
} from '$shared/storage/backup';
import {
  clearTelemetry,
  getRecentTelemetry,
  isPrivacySignalEnabled,
  trackError,
  trackEvent,
} from '$shared/telemetry';
import {
  COLORS_STORAGE_KEY,
  getContrastRatio,
  getStoredColorOverrides,
  isValidHex,
  pickContrastInk,
} from '$shared/ui/color-tokens';
import { THEME_STORAGE_KEY } from '$shared/ui/theme-init';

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

describe('router', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('normalizes query strings, hashes, leading, and trailing slashes', () => {
    expect(normalizePath('/')).toBe('/');
    expect(normalizePath('')).toBe('/');
    expect(normalizePath('/settings/?tab=colors#top')).toBe('/settings');
    expect(normalizePath('workspace///')).toBe('/workspace');
  });

  it('matches registered routes and falls back to not-found', () => {
    expect(matchRoute('/')).toBe('landing');
    expect(matchRoute('/workspace/')).toBe('workspace');
    expect(matchRoute('/settings')).toBe('settings');
    expect(matchRoute('/unknown-path')).toBe('not-found');
  });

  it('rejects cross-origin and non-HTTP(S) URLs while pushing same-origin routes', () => {
    const pushState = vi.fn();
    const replaceState = vi.fn();
    const doc = { title: '' };

    vi.stubGlobal('window', {
      location: { origin: 'https://app.test', pathname: '/', search: '', hash: '' },
      history: { pushState, replaceState },
    });
    vi.stubGlobal('document', doc);

    navigate('javascript:alert(1)');
    navigate('data:text/html,hi');
    navigate('https://evil.example/workspace');
    expect(pushState).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();

    navigate('/settings?section=colors');
    expect(pushState).toHaveBeenCalledWith(null, '', '/settings?section=colors');
    expect(doc.title).toContain('Settings');

    navigate('/workspace', { replace: true });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/workspace');
  });
});

describe('color-tokens', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('validates strict 6-digit hex codes and computes WCAG contrast', () => {
    expect(isValidHex('#ff7a1a')).toBe(true);
    expect(isValidHex('#fff')).toBe(false);
    expect(isValidHex('ff7a1a')).toBe(false);

    expect(getContrastRatio('#fafafa', '#101010')).toBeGreaterThan(18);
    expect(pickContrastInk('#f5df2e')).toBe('#101010');
    expect(pickContrastInk('#0c7f27')).toBe('#fafafa');
  });

  it('ignores array or malformed JSON in localStorage', () => {
    const storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);

    storage.setItem(COLORS_STORAGE_KEY, '[]');
    expect(getStoredColorOverrides()).toEqual({ light: {}, dark: {} });

    storage.setItem(
      COLORS_STORAGE_KEY,
      JSON.stringify({ light: { accent: '#00AAFF', invalid: '#111111', bad: 'red' }, dark: [] }),
    );
    expect(getStoredColorOverrides()).toEqual({
      light: { accent: '#00aaff' },
      dark: {},
    });
  });
});

describe('backup', () => {
  let storage: Storage;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects array payloads without wiping existing localStorage data', () => {
    storage.setItem(THEME_STORAGE_KEY, 'dark');
    storage.setItem(WORKSPACE_STORAGE_KEY, 'important note');

    const rootArray = importBackupJson('[]');
    expect(rootArray.ok).toBe(false);

    const dataArray = importBackupJson(JSON.stringify({ schemaVersion: 1, data: [] }));
    expect(dataArray.ok).toBe(false);

    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(storage.getItem(WORKSPACE_STORAGE_KEY)).toBe('important note');
  });

  it('atomically rejects invalid field types without altering existing storage', () => {
    storage.setItem(THEME_STORAGE_KEY, 'dark');
    storage.setItem(WORKSPACE_STORAGE_KEY, 'keep me');

    const badTheme = importBackupJson(
      JSON.stringify({ schemaVersion: 1, data: { [THEME_STORAGE_KEY]: 'sepia' } }),
    );
    expect(badTheme.ok).toBe(false);

    const badNotes = importBackupJson(
      JSON.stringify({ schemaVersion: 1, data: { [WORKSPACE_STORAGE_KEY]: 12345 } }),
    );
    expect(badNotes.ok).toBe(false);

    const badColors = importBackupJson(
      JSON.stringify({ schemaVersion: 1, data: { [COLORS_STORAGE_KEY]: 'not-json' } }),
    );
    expect(badColors.ok).toBe(false);

    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(storage.getItem(WORKSPACE_STORAGE_KEY)).toBe('keep me');
  });

  it('rejects oversized payloads exceeding the 2 MB UTF-8 cap (string and File)', async () => {
    const oversized = JSON.stringify({
      schemaVersion: 1,
      data: { [WORKSPACE_STORAGE_KEY]: 'a'.repeat(2 * 1024 * 1024 + 1) },
    });

    const jsonResult = importBackupJson(oversized);
    expect(jsonResult.ok).toBe(false);
    expect(jsonResult.message).toContain('2 MB');

    const hugeFile = new File([oversized], 'huge.json', { type: 'application/json' });
    const fileResult = await importBackupFile(hugeFile);
    expect(fileResult.ok).toBe(false);
    expect(fileResult.message).toContain('2 MB');
  });

  it('sanitizes colors, prunes defaults, enforces note length, and clears omitted keys', () => {
    storage.setItem(THEME_STORAGE_KEY, 'dark');

    const raw = JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-12-25T00:00:00.000Z',
      data: {
        [COLORS_STORAGE_KEY]: JSON.stringify({
          dark: { accent: '#38BDF8', canvas: '#101010', border: 'not-a-hex' },
        }),
        [WORKSPACE_STORAGE_KEY]: 'x'.repeat(MAX_NOTES_LENGTH + 50),
        unknownKey: 'should-be-ignored',
      },
    });

    const result = importBackupJson(raw);
    expect(result.ok).toBe(true);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(storage.getItem('unknownKey')).toBeNull();
    expect(storage.getItem(COLORS_STORAGE_KEY)).toBe('{"dark":{"accent":"#38bdf8"}}');
    expect(storage.getItem(WORKSPACE_STORAGE_KEY)?.length).toBe(MAX_NOTES_LENGTH);

    const snapshot = createBackupPayload();
    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.data[THEME_STORAGE_KEY]).toBe('system');

    clearAllLocalData();
    expect(storage.length).toBe(0);
  });

  it('rolls back earlier keys if localStorage.setItem throws mid-restore', () => {
    storage.setItem(THEME_STORAGE_KEY, 'dark');
    storage.setItem(WORKSPACE_STORAGE_KEY, 'original note');

    const throwingStorage: Storage = {
      get length() {
        return storage.length;
      },
      clear: () => storage.clear(),
      getItem: (key) => storage.getItem(key),
      key: (index) => storage.key(index),
      removeItem: (key) => storage.removeItem(key),
      setItem(key, value) {
        if (key === WORKSPACE_STORAGE_KEY) {
          throw new Error('QuotaExceededError');
        }
        storage.setItem(key, value);
      },
    };
    vi.stubGlobal('localStorage', throwingStorage);

    const payload = JSON.stringify({
      schemaVersion: 1,
      data: {
        [THEME_STORAGE_KEY]: 'light',
        [WORKSPACE_STORAGE_KEY]: 'huge replacement note',
      },
    });

    const result = importBackupJson(payload);
    expect(result.ok).toBe(false);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(storage.getItem(WORKSPACE_STORAGE_KEY)).toBe('original note');
  });
});

describe('telemetry', () => {
  beforeEach(() => {
    clearTelemetry();
  });

  afterEach(() => {
    clearTelemetry();
    vi.unstubAllGlobals();
  });

  it('records events and truncated errors when privacy signals are unset', () => {
    vi.stubGlobal('navigator', { globalPrivacyControl: false, doNotTrack: null });
    expect(isPrivacySignalEnabled()).toBe(false);

    trackEvent('test_event', { count: 1 });
    trackError('unit', new Error('e'.repeat(200)));
    trackError('rejection', 'Network offline');
    trackError('fallback', { code: 500 });

    const events = getRecentTelemetry();
    expect(events).toHaveLength(4);
    expect(events[0]?.name).toBe('test_event');
    expect(String(events[1]?.metadata?.message)).toHaveLength(160);
    expect(events[2]?.metadata?.message).toBe('Network offline');
    expect(events[3]?.metadata?.message).toBe('Unknown error');
  });

  it('suppresses recording when GPC or DNT is enabled', () => {
    vi.stubGlobal('navigator', { globalPrivacyControl: true, doNotTrack: null });
    expect(isPrivacySignalEnabled()).toBe(true);

    trackEvent('blocked_event');
    expect(getRecentTelemetry()).toHaveLength(0);

    vi.stubGlobal('navigator', { globalPrivacyControl: false, doNotTrack: '1' });
    expect(isPrivacySignalEnabled()).toBe(true);

    trackEvent('blocked_dnt');
    expect(getRecentTelemetry()).toHaveLength(0);
  });
});
