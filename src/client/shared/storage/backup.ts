/**
 * Local-first JSON backup, schema migration, validation, snapshot restore, and reset utility.
 *
 * Enforces an explicit key allowlist, a 2 MB UTF-8 byte cap, `Object.hasOwn`
 * prototype-pollution guards, atomic per-key validation, and default pruning
 * before writing to `localStorage`.
 */

import {
  COLOR_TOKENS,
  COLORS_STORAGE_KEY,
  isValidHex,
  type StoredColorOverrides,
} from '$shared/ui/color-tokens';
import {
  DEFAULT_SHOW_TOP_THEME,
  isDefaultQuickNav,
  QUICK_NAV_CATALOG,
  QUICK_NAV_STORAGE_KEY,
  QUICK_NAV_THEME_STORAGE_KEY,
  type QuickNavId,
  syncQuickNav,
} from '$shared/ui/quick-nav';
import { SCROLL_MEMORY_STORAGE_KEY, syncPageScrollMemory } from '$shared/ui/scroll-memory';
import {
  applyTheme,
  getStoredTheme,
  THEME_STORAGE_KEY,
  type ThemeMode,
} from '$shared/ui/theme-init';

export const WORKSPACE_STORAGE_KEY = 'app-workspace-notes';
export const MAX_NOTES_LENGTH = 200_000;
export const BACKUP_SCHEMA_VERSION = 1;

const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
const MAX_SCROLL_ENTRIES = 50;

/** Complete allowlist of `localStorage` keys managed by backup/restore/wipe. */
export const BACKUP_STORAGE_KEYS = [
  THEME_STORAGE_KEY,
  COLORS_STORAGE_KEY,
  WORKSPACE_STORAGE_KEY,
  QUICK_NAV_STORAGE_KEY,
  QUICK_NAV_THEME_STORAGE_KEY,
  SCROLL_MEMORY_STORAGE_KEY,
] as const;

type BackupKey = (typeof BACKUP_STORAGE_KEYS)[number];

const QUICK_NAV_ID_SET = new Set<string>(QUICK_NAV_CATALOG.map((item) => item.id));

export interface BackupPayload {
  readonly schemaVersion: 1;
  readonly exportedAt: string;
  readonly data: Partial<Record<BackupKey, string>>;
}

export interface BackupImportResult {
  readonly ok: boolean;
  readonly restoredKeys: readonly BackupKey[];
  readonly message: string;
}

type SanitizeResult = { readonly ok: true; readonly value: string | null } | { readonly ok: false };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isThemeModeValue(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

function getUtf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).byteLength;
  }
  return text.length;
}

function sanitizeColorStorageJson(raw: unknown): SanitizeResult {
  if (typeof raw !== 'string') return { ok: false };

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return { ok: false };

    const clean: StoredColorOverrides = { light: {}, dark: {} };

    for (const mode of ['light', 'dark'] as const) {
      const source = parsed[mode];
      if (!isPlainObject(source)) continue;

      for (const token of COLOR_TOKENS) {
        if (!Object.hasOwn(source, token.key)) continue;
        const val = source[token.key];
        if (typeof val !== 'string') continue;

        const hex = val.trim().toLowerCase();
        if (isValidHex(hex) && hex !== token[mode].toLowerCase()) {
          clean[mode][token.key] = hex;
        }
      }
    }

    const hasLight = Object.keys(clean.light).length > 0;
    const hasDark = Object.keys(clean.dark).length > 0;
    if (!hasLight && !hasDark) return { ok: true, value: null };

    const output: Partial<StoredColorOverrides> = {};
    if (hasLight) output.light = clean.light;
    if (hasDark) output.dark = clean.dark;
    return { ok: true, value: JSON.stringify(output) };
  } catch {
    return { ok: false };
  }
}

function sanitizeQuickNavJson(raw: unknown): SanitizeResult {
  if (typeof raw !== 'string') return { ok: false };

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { ok: false };

    const seen = new Set<QuickNavId>();
    const clean: QuickNavId[] = [];

    for (const entry of parsed) {
      if (typeof entry !== 'string' || !QUICK_NAV_ID_SET.has(entry)) continue;
      const id = entry as QuickNavId;
      if (!seen.has(id)) {
        seen.add(id);
        clean.push(id);
      }
    }

    if (clean.length === 0 || isDefaultQuickNav(clean)) {
      return { ok: true, value: null };
    }
    return { ok: true, value: JSON.stringify(clean) };
  } catch {
    return { ok: false };
  }
}

function sanitizeScrollMemoryJson(raw: unknown): SanitizeResult {
  if (typeof raw !== 'string') return { ok: false };

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return { ok: false };

    const clean: Record<string, number> = {};
    let count = 0;

    for (const [key, value] of Object.entries(parsed)) {
      if (!Object.hasOwn(parsed, key)) continue;
      if (key.length === 0 || key.length > 200 || !key.startsWith('/')) continue;
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        clean[key] = Math.round(value);
        count += 1;
        if (count >= MAX_SCROLL_ENTRIES) break;
      }
    }

    return { ok: true, value: count > 0 ? JSON.stringify(clean) : null };
  } catch {
    return { ok: false };
  }
}

/**
 * Validates and migrates a parsed backup payload to the current {@link BACKUP_SCHEMA_VERSION}.
 * Add future schema upgrade steps here (e.g. v1 -> v2) so old exports stay importable.
 */
export function migrateBackupPayload(
  parsed: unknown,
): { ok: true; data: Record<string, unknown> } | { ok: false; message: string } {
  if (!isPlainObject(parsed)) {
    return { ok: false, message: 'Backup format is not a JSON object.' };
  }

  if (parsed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return { ok: false, message: 'Unsupported backup schema version.' };
  }

  if (!isPlainObject(parsed.data)) {
    return { ok: false, message: 'Backup file is missing a valid data object.' };
  }

  return { ok: true, data: parsed.data };
}

/**
 * Snapshots all allowlisted `localStorage` keys into a versioned {@link BackupPayload}.
 * Always serializes `theme-mode` (including `'system'`) so exported files are self-describing.
 */
export function createBackupPayload(): BackupPayload {
  const data: Partial<Record<BackupKey, string>> = {
    [THEME_STORAGE_KEY]: getStoredTheme(),
  };

  if (typeof localStorage !== 'undefined') {
    for (const key of BACKUP_STORAGE_KEYS) {
      if (key === THEME_STORAGE_KEY) continue;
      try {
        const value = localStorage.getItem(key);
        if (value !== null) {
          data[key] = value;
        }
      } catch {
        // Ignore restricted storage environments.
      }
    }
  }

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  };
}

/**
 * Triggers a browser download of {@link createBackupPayload} as `<prefix>-YYYY-MM-DD.json`.
 *
 * @returns `false` in non-browser environments where `document` or `URL` is unavailable.
 */
export function downloadBackup(filenamePrefix = 'local-backup'): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return false;

  const payload = createBackupPayload();
  const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);

  try {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filenamePrefix}-${dateStamp}.json`;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    return true;
  } finally {
    // Delay revocation slightly so Safari/Firefox finish initiating the download.
    globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/**
 * Validates, migrates, sanitizes, and restores a full backup snapshot from JSON text.
 *
 * Validates all present allowlisted keys before mutating `localStorage` so invalid
 * backups never partially overwrite existing data. Allowlisted keys omitted from `data`
 * are cleared back to defaults, then theme, quick nav, and scroll subscribers sync.
 */
export function importBackupJson(rawText: string): BackupImportResult {
  if (typeof localStorage === 'undefined') {
    return { ok: false, restoredKeys: [], message: 'Local storage is unavailable.' };
  }

  if (getUtf8ByteLength(rawText) > MAX_BACKUP_BYTES) {
    return { ok: false, restoredKeys: [], message: 'Backup file exceeds the 2 MB safety limit.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, restoredKeys: [], message: 'Invalid JSON file.' };
  }

  const migrated = migrateBackupPayload(parsed);
  if (!migrated.ok) {
    return { ok: false, restoredKeys: [], message: migrated.message };
  }

  const source = migrated.data;
  const staged = new Map<BackupKey, string | null>();
  const restoredKeys: BackupKey[] = [];

  // 1. Theme mode
  if (!Object.hasOwn(source, THEME_STORAGE_KEY)) {
    staged.set(THEME_STORAGE_KEY, null);
  } else if (!isThemeModeValue(source[THEME_STORAGE_KEY])) {
    return { ok: false, restoredKeys: [], message: 'Backup contains an invalid theme mode value.' };
  } else {
    const mode = source[THEME_STORAGE_KEY];
    staged.set(THEME_STORAGE_KEY, mode === 'system' ? null : mode);
    restoredKeys.push(THEME_STORAGE_KEY);
  }

  // 2. Custom theme colors
  if (!Object.hasOwn(source, COLORS_STORAGE_KEY)) {
    staged.set(COLORS_STORAGE_KEY, null);
  } else {
    const sanitized = sanitizeColorStorageJson(source[COLORS_STORAGE_KEY]);
    if (!sanitized.ok) {
      return { ok: false, restoredKeys: [], message: 'Backup contains invalid theme colors data.' };
    }
    staged.set(COLORS_STORAGE_KEY, sanitized.value);
    restoredKeys.push(COLORS_STORAGE_KEY);
  }

  // 3. Workspace notes
  if (!Object.hasOwn(source, WORKSPACE_STORAGE_KEY)) {
    staged.set(WORKSPACE_STORAGE_KEY, null);
  } else if (typeof source[WORKSPACE_STORAGE_KEY] !== 'string') {
    return { ok: false, restoredKeys: [], message: 'Backup contains invalid workspace notes.' };
  } else {
    const notes = source[WORKSPACE_STORAGE_KEY].slice(0, MAX_NOTES_LENGTH);
    staged.set(WORKSPACE_STORAGE_KEY, notes.length > 0 ? notes : null);
    restoredKeys.push(WORKSPACE_STORAGE_KEY);
  }

  // 4. Quick navigation pinned items
  if (!Object.hasOwn(source, QUICK_NAV_STORAGE_KEY)) {
    staged.set(QUICK_NAV_STORAGE_KEY, null);
  } else {
    const sanitized = sanitizeQuickNavJson(source[QUICK_NAV_STORAGE_KEY]);
    if (!sanitized.ok) {
      return {
        ok: false,
        restoredKeys: [],
        message: 'Backup contains invalid quick navigation data.',
      };
    }
    staged.set(QUICK_NAV_STORAGE_KEY, sanitized.value);
    restoredKeys.push(QUICK_NAV_STORAGE_KEY);
  }

  // 5. Top-bar theme toggle visibility
  if (!Object.hasOwn(source, QUICK_NAV_THEME_STORAGE_KEY)) {
    staged.set(QUICK_NAV_THEME_STORAGE_KEY, null);
  } else if (
    source[QUICK_NAV_THEME_STORAGE_KEY] !== '0' &&
    source[QUICK_NAV_THEME_STORAGE_KEY] !== '1'
  ) {
    return {
      ok: false,
      restoredKeys: [],
      message: 'Backup contains an invalid top-bar theme toggle value.',
    };
  } else {
    const show = source[QUICK_NAV_THEME_STORAGE_KEY] === '1';
    staged.set(
      QUICK_NAV_THEME_STORAGE_KEY,
      show === DEFAULT_SHOW_TOP_THEME ? null : show ? '1' : '0',
    );
    restoredKeys.push(QUICK_NAV_THEME_STORAGE_KEY);
  }

  // 6. Saved per-page scroll positions
  if (!Object.hasOwn(source, SCROLL_MEMORY_STORAGE_KEY)) {
    staged.set(SCROLL_MEMORY_STORAGE_KEY, null);
  } else {
    const sanitized = sanitizeScrollMemoryJson(source[SCROLL_MEMORY_STORAGE_KEY]);
    if (!sanitized.ok) {
      return {
        ok: false,
        restoredKeys: [],
        message: 'Backup contains invalid scroll memory data.',
      };
    }
    staged.set(SCROLL_MEMORY_STORAGE_KEY, sanitized.value);
    restoredKeys.push(SCROLL_MEMORY_STORAGE_KEY);
  }

  // Snapshot existing values and commit staged writes atomically.
  const previous = new Map<BackupKey, string | null>();
  try {
    for (const key of BACKUP_STORAGE_KEYS) {
      previous.set(key, localStorage.getItem(key));
    }

    for (const [key, value] of staged.entries()) {
      if (value === null) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, value);
      }
    }
  } catch {
    for (const [key, oldValue] of previous.entries()) {
      try {
        if (oldValue === null) {
          localStorage.removeItem(key);
        } else {
          localStorage.setItem(key, oldValue);
        }
      } catch {
        // Best-effort rollback if storage remains unavailable.
      }
    }
    return {
      ok: false,
      restoredKeys: [],
      message: 'Failed to write restored data to local storage.',
    };
  }

  applyTheme(getStoredTheme());
  syncQuickNav();
  syncPageScrollMemory();

  return {
    ok: true,
    restoredKeys,
    message:
      restoredKeys.length > 0
        ? `Restored ${restoredKeys.length} setting group(s).`
        : 'Backup verified; defaults restored.',
  };
}

/** Reads a browser `File` (enforcing the 2 MB cap before reading) and restores it via {@link importBackupJson}. */
export async function importBackupFile(file: File): Promise<BackupImportResult> {
  if (file.size > MAX_BACKUP_BYTES) {
    return { ok: false, restoredKeys: [], message: 'Backup file exceeds the 2 MB safety limit.' };
  }

  try {
    const text = await file.text();
    return importBackupJson(text);
  } catch {
    return { ok: false, restoredKeys: [], message: 'Could not read the selected file.' };
  }
}

/** Removes all allowlisted keys from `localStorage` and resets theme, quick nav, and scroll state. */
export function clearAllLocalData(): void {
  if (typeof localStorage !== 'undefined') {
    for (const key of BACKUP_STORAGE_KEYS) {
      try {
        localStorage.removeItem(key);
      } catch {
        // Ignore restricted storage errors.
      }
    }
  }

  applyTheme('system');
  syncQuickNav();
  syncPageScrollMemory();
}
