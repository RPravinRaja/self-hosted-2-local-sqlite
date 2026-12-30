/**
 * Single TypeScript source of truth for user-customizable top quick-navigation
 * shortcuts. Persists ordered shortcut IDs in `localStorage` and broadcasts
 * same-tab updates via `subscribeQuickNav()`.
 */

import { ROUTE_PATHS, type RouteId } from '../../router';

export type SettingsSectionId = 'all' | 'appearance' | 'colors' | 'quick-nav' | 'data' | 'privacy';

export type QuickNavGroup = 'main' | 'settings' | 'resources';

export type QuickNavId =
  | 'landing'
  | 'workspace'
  | 'settings'
  | 'settings-appearance'
  | 'settings-colors'
  | 'settings-data'
  | 'settings-privacy'
  | 'support'
  | 'privacy'
  | 'terms'
  | 'refunds'
  | 'licenses';

export interface QuickNavDef {
  readonly id: QuickNavId;
  readonly label: string;
  readonly group: QuickNavGroup;
  readonly route: RouteId;
  readonly href: string;
  readonly settingsSection?: SettingsSectionId;
}

export const QUICK_NAV_STORAGE_KEY = 'quick-nav-items';
export const QUICK_NAV_THEME_STORAGE_KEY = 'quick-nav-show-theme';
export const DEFAULT_SHOW_TOP_THEME = true;

export const DEFAULT_QUICK_NAV_IDS: readonly QuickNavId[] = [
  'landing',
  'workspace',
  'settings',
] as const;

export const QUICK_NAV_GROUPS: readonly {
  readonly id: QuickNavGroup;
  readonly label: string;
}[] = [
  { id: 'main', label: 'Main Pages' },
  { id: 'settings', label: 'Settings Shortcuts' },
  { id: 'resources', label: 'Resources & Legal' },
] as const;

export const QUICK_NAV_CATALOG: readonly QuickNavDef[] = [
  // Main Pages
  { id: 'landing', label: 'Home', group: 'main', route: 'landing', href: ROUTE_PATHS.landing },
  {
    id: 'workspace',
    label: 'Workspace',
    group: 'main',
    route: 'workspace',
    href: ROUTE_PATHS.workspace,
  },
  {
    id: 'settings',
    label: 'Settings',
    group: 'main',
    route: 'settings',
    href: ROUTE_PATHS.settings,
  },

  // Settings Shortcuts (jump directly to a Settings section)
  {
    id: 'settings-appearance',
    label: 'Appearance',
    group: 'settings',
    route: 'settings',
    href: `${ROUTE_PATHS.settings}?section=appearance`,
    settingsSection: 'appearance',
  },
  {
    id: 'settings-colors',
    label: 'Colors',
    group: 'settings',
    route: 'settings',
    href: `${ROUTE_PATHS.settings}?section=colors`,
    settingsSection: 'colors',
  },
  {
    id: 'settings-data',
    label: 'Local Data',
    group: 'settings',
    route: 'settings',
    href: `${ROUTE_PATHS.settings}?section=data`,
    settingsSection: 'data',
  },
  {
    id: 'settings-privacy',
    label: 'Privacy Signals',
    group: 'settings',
    route: 'settings',
    href: `${ROUTE_PATHS.settings}?section=privacy`,
    settingsSection: 'privacy',
  },

  // Resources & Legal
  {
    id: 'support',
    label: 'Support',
    group: 'resources',
    route: 'support',
    href: ROUTE_PATHS.support,
  },
  {
    id: 'privacy',
    label: 'Privacy',
    group: 'resources',
    route: 'privacy',
    href: ROUTE_PATHS.privacy,
  },
  { id: 'terms', label: 'Terms', group: 'resources', route: 'terms', href: ROUTE_PATHS.terms },
  {
    id: 'refunds',
    label: 'Refunds',
    group: 'resources',
    route: 'refunds',
    href: ROUTE_PATHS.refunds,
  },
  {
    id: 'licenses',
    label: 'Licenses',
    group: 'resources',
    route: 'licenses',
    href: ROUTE_PATHS.licenses,
  },
] as const;

const CATALOG_MAP = new Map<QuickNavId, QuickNavDef>(
  QUICK_NAV_CATALOG.map((item) => [item.id, item]),
);

type QuickNavListener = (ids: QuickNavId[]) => void;
type TopThemeListener = (show: boolean) => void;

const listeners = new Set<QuickNavListener>();
const topThemeListeners = new Set<TopThemeListener>();

function notifyListeners(ids: QuickNavId[]): void {
  for (const listener of listeners) {
    listener(ids);
  }
}

function notifyTopThemeListeners(show: boolean): void {
  for (const listener of topThemeListeners) {
    listener(show);
  }
}

function sanitizeIds(raw: unknown): QuickNavId[] {
  if (!Array.isArray(raw)) return [...DEFAULT_QUICK_NAV_IDS];

  const seen = new Set<QuickNavId>();
  const clean: QuickNavId[] = [];

  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const candidate = entry as QuickNavId;
    if (CATALOG_MAP.has(candidate) && !seen.has(candidate)) {
      seen.add(candidate);
      clean.push(candidate);
    }
  }

  return clean.length > 0 ? clean : [...DEFAULT_QUICK_NAV_IDS];
}

export function isDefaultQuickNav(ids: readonly QuickNavId[]): boolean {
  return (
    ids.length === DEFAULT_QUICK_NAV_IDS.length &&
    ids.every((id, index) => id === DEFAULT_QUICK_NAV_IDS[index])
  );
}

export function getQuickNavItem(id: string): QuickNavDef | undefined {
  return CATALOG_MAP.get(id as QuickNavId);
}

export function resolveQuickNavItems(ids: readonly QuickNavId[]): QuickNavDef[] {
  const resolved: QuickNavDef[] = [];
  for (const id of ids) {
    const def = CATALOG_MAP.get(id);
    if (def) resolved.push(def);
  }
  return resolved;
}

/** Reads and sanitizes pinned top-bar shortcut IDs from `localStorage`. */
export function getStoredQuickNavIds(): QuickNavId[] {
  if (typeof localStorage === 'undefined') {
    return [...DEFAULT_QUICK_NAV_IDS];
  }

  try {
    const raw = localStorage.getItem(QUICK_NAV_STORAGE_KEY);
    if (!raw) return [...DEFAULT_QUICK_NAV_IDS];
    return sanitizeIds(JSON.parse(raw));
  } catch {
    return [...DEFAULT_QUICK_NAV_IDS];
  }
}

function saveQuickNavIds(ids: readonly QuickNavId[]): void {
  if (typeof localStorage === 'undefined') return;

  try {
    if (isDefaultQuickNav(ids)) {
      localStorage.removeItem(QUICK_NAV_STORAGE_KEY);
    } else {
      localStorage.setItem(QUICK_NAV_STORAGE_KEY, JSON.stringify(ids));
    }
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function subscribeQuickNav(listener: QuickNavListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Reads whether the theme switcher should be shown in the top navigation bar. */
export function getStoredShowTopTheme(): boolean {
  if (typeof localStorage === 'undefined') {
    return DEFAULT_SHOW_TOP_THEME;
  }

  try {
    const raw = localStorage.getItem(QUICK_NAV_THEME_STORAGE_KEY);
    if (raw === '1') return true;
    if (raw === '0') return false;
    return DEFAULT_SHOW_TOP_THEME;
  } catch {
    return DEFAULT_SHOW_TOP_THEME;
  }
}

function saveShowTopTheme(show: boolean): void {
  if (typeof localStorage === 'undefined') return;

  try {
    if (show === DEFAULT_SHOW_TOP_THEME) {
      localStorage.removeItem(QUICK_NAV_THEME_STORAGE_KEY);
    } else {
      localStorage.setItem(QUICK_NAV_THEME_STORAGE_KEY, show ? '1' : '0');
    }
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function subscribeTopTheme(listener: TopThemeListener): () => void {
  topThemeListeners.add(listener);
  return () => {
    topThemeListeners.delete(listener);
  };
}

export function setShowTopTheme(show: boolean): boolean {
  saveShowTopTheme(show);
  notifyTopThemeListeners(show);
  return show;
}

export function toggleShowTopTheme(): boolean {
  return setShowTopTheme(!getStoredShowTopTheme());
}

/** Re-reads storage and broadcasts updates (useful after backup import/wipe or cross-tab sync). */
export function syncQuickNav(): QuickNavId[] {
  const next = getStoredQuickNavIds();
  notifyListeners(next);
  notifyTopThemeListeners(getStoredShowTopTheme());
  return next;
}

export function setQuickNavIds(ids: readonly QuickNavId[]): QuickNavId[] {
  const clean = sanitizeIds(ids);
  saveQuickNavIds(clean);
  notifyListeners(clean);
  return clean;
}

export function toggleQuickNavItem(id: QuickNavId): QuickNavId[] {
  const current = getStoredQuickNavIds();
  if (current.includes(id)) {
    if (current.length <= 1) return current;
    return setQuickNavIds(current.filter((item) => item !== id));
  }
  return setQuickNavIds([...current, id]);
}

export function moveQuickNavItem(id: QuickNavId, direction: -1 | 1): QuickNavId[] {
  const current = getStoredQuickNavIds();
  const index = current.indexOf(id);
  const targetIndex = index + direction;
  if (index === -1 || targetIndex < 0 || targetIndex >= current.length) {
    return current;
  }

  const next = [...current];
  const currentItem = next[index];
  const targetItem = next[targetIndex];
  if (!currentItem || !targetItem) return current;

  next[index] = targetItem;
  next[targetIndex] = currentItem;
  return setQuickNavIds(next);
}

export function resetQuickNav(): QuickNavId[] {
  const defaults = [...DEFAULT_QUICK_NAV_IDS];
  saveQuickNavIds(defaults);
  notifyListeners(defaults);
  setShowTopTheme(DEFAULT_SHOW_TOP_THEME);
  return defaults;
}
