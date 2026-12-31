/**
 * Single TypeScript source of truth for the 11 user-editable CSS design tokens.
 *
 * INVARIANTS:
 * - Keep {@link COLORS_STORAGE_KEY} and all `light`/`dark` default hexes in
 *   exact sync with `src/client/app.css` (and canvas fallbacks in `public/theme-boot.js`).
 * - Keep the `0.3291` APCA crossover in {@link pickContrastInk} synced with `public/theme-boot.js`.
 * - One-way dependency: NEVER import `./theme-init` here (prevents circular imports).
 */

export type ResolvedColorMode = 'light' | 'dark';
export type ColorTokenGroup = 'neutral' | 'accent' | 'semantic';

export type ColorTokenKey =
  | 'canvas'
  | 'surface'
  | 'ink'
  | 'ink-muted'
  | 'border'
  | 'accent'
  | 'accent-ink'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info';

export interface ColorTokenDef {
  readonly key: ColorTokenKey;
  readonly label: string;
  readonly group: ColorTokenGroup;
  readonly light: string;
  readonly dark: string;
}

export type ModeColorOverrides = Partial<Record<ColorTokenKey, string>>;

export interface StoredColorOverrides {
  light: ModeColorOverrides;
  dark: ModeColorOverrides;
}

/** `localStorage` key shared with `public/theme-boot.js`. */
export const COLORS_STORAGE_KEY = 'theme-colors';

export const COLOR_TOKEN_GROUPS: readonly {
  readonly id: ColorTokenGroup;
  readonly label: string;
}[] = [
  { id: 'neutral', label: 'Neutrals' },
  { id: 'accent', label: 'Brand Accent' },
  { id: 'semantic', label: 'Semantic Status' },
] as const;

export const COLOR_TOKENS: readonly ColorTokenDef[] = [
  // Neutrals (5 editable; --surface-2 is auto-derived in app.css)
  { key: 'canvas', label: 'Canvas', group: 'neutral', light: '#fafafa', dark: '#101010' },
  { key: 'surface', label: 'Surface', group: 'neutral', light: '#f2f2f2', dark: '#181818' },
  { key: 'ink', label: 'Primary Text', group: 'neutral', light: '#101010', dark: '#fafafa' },
  { key: 'ink-muted', label: 'Muted Text', group: 'neutral', light: '#525252', dark: '#a3a3a3' },
  { key: 'border', label: 'Border', group: 'neutral', light: '#e5e5e5', dark: '#262626' },

  // Brand Accent (Amber default; --accent-soft is auto-derived in app.css)
  { key: 'accent', label: 'Accent', group: 'accent', light: '#9f4100', dark: '#fa7814' },
  { key: 'accent-ink', label: 'Accent Text', group: 'accent', light: '#fafafa', dark: '#101010' },

  // Semantic Status (4 editable; *-ink auto-calculated here, *-soft auto-derived in app.css)
  { key: 'success', label: 'Success', group: 'semantic', light: '#096d22', dark: '#22e548' },
  { key: 'warning', label: 'Warning', group: 'semantic', light: '#8a5000', dark: '#f5df2e' },
  { key: 'danger', label: 'Danger', group: 'semantic', light: '#b51b1b', dark: '#ff4242' },
  { key: 'info', label: 'Info', group: 'semantic', light: '#005fa3', dark: '#64c8ff' },
] as const;

const TOKEN_MAP = new Map<ColorTokenKey, ColorTokenDef>(
  COLOR_TOKENS.map((token) => [token.key, token]),
);

const AUTO_INK_TOKENS = new Set<ColorTokenKey>(['success', 'warning', 'danger', 'info']);
const HEX_RE = /^#[0-9a-f]{6}$/i;

type ColorListener = (overrides: StoredColorOverrides) => void;
const colorListeners = new Set<ColorListener>();

function notifyColorListeners(overrides: StoredColorOverrides): void {
  for (const listener of colorListeners) {
    listener(overrides);
  }
}

/**
 * Checks whether a string is an exact 6-digit `#rrggbb` hex color.
 *
 * @example
 * isValidHex('#fa7814') // true
 * isValidHex('#fff')    // false
 */
export function isValidHex(value: string): boolean {
  return HEX_RE.test(value);
}

function normalizeHex(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return HEX_RE.test(trimmed) ? trimmed.toLowerCase() : null;
}

function toLinear(pair: string): number {
  const c = Number.parseInt(pair, 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  return (
    0.2126 * toLinear(hex.slice(1, 3)) +
    0.7152 * toLinear(hex.slice(3, 5)) +
    0.0722 * toLinear(hex.slice(5, 7))
  );
}

function apcaLuminance(hex: string): number {
  const r = (Number.parseInt(hex.slice(1, 3), 16) / 255) ** 2.4;
  const g = (Number.parseInt(hex.slice(3, 5), 16) / 255) ** 2.4;
  const b = (Number.parseInt(hex.slice(5, 7), 16) / 255) ** 2.4;
  return 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
}

function clampApcaBlack(y: number): number {
  return y > 0.022 ? y : y + (0.022 - y) ** Math.SQRT2;
}

/**
 * Returns the WCAG 2.1 contrast ratio (`1..21`) between two `#rrggbb` colors,
 * or `21` if either argument is invalid.
 */
export function getContrastRatio(hexA: string, hexB: string): number {
  const cleanA = normalizeHex(hexA);
  const cleanB = normalizeHex(hexB);
  if (!cleanA || !cleanB) return 21;
  const l1 = relativeLuminance(cleanA);
  const l2 = relativeLuminance(cleanB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/**
 * Returns absolute APCA perceptual contrast (`0..108` Lc) for `textHex` on `bgHex`,
 * or `100` if either argument is invalid.
 */
export function getApcaContrast(textHex: string, bgHex: string): number {
  const cleanText = normalizeHex(textHex);
  const cleanBg = normalizeHex(bgHex);
  if (!cleanText || !cleanBg) return 100;

  const yTxt = clampApcaBlack(apcaLuminance(cleanText));
  const yBg = clampApcaBlack(apcaLuminance(cleanBg));
  if (Math.abs(yBg - yTxt) < 0.0005) return 0;

  if (yBg > yTxt) {
    const sapc = (yBg ** 0.56 - yTxt ** 0.57) * 1.14;
    return sapc < 0.1 ? 0 : (sapc - 0.027) * 100;
  }

  const sapc = (yBg ** 0.65 - yTxt ** 0.62) * 1.14;
  return sapc > -0.1 ? 0 : Math.abs((sapc + 0.027) * 100);
}

/**
 * Picks whichever foreground ink (`'#101010'` or `'#fafafa'`) yields higher
 * APCA perceptual contrast against `hex` (guaranteed `>= Lc 52.6` across all colors).
 *
 * Uses the exact `0.3291` APCA crossover mirrored in `public/theme-boot.js`.
 */
export function pickContrastInk(hex: string): '#101010' | '#fafafa' {
  const normalized = normalizeHex(hex);
  if (!normalized) return '#fafafa';
  return apcaLuminance(normalized) >= 0.3291 ? '#101010' : '#fafafa';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sanitizePalette(raw: unknown): ModeColorOverrides {
  const clean: ModeColorOverrides = {};
  if (!isPlainObject(raw)) return clean;

  for (const token of COLOR_TOKENS) {
    if (!Object.hasOwn(raw, token.key)) continue;
    const hex = normalizeHex(raw[token.key]);
    if (hex) {
      clean[token.key] = hex;
    }
  }

  return clean;
}

/** Reads and sanitizes stored color overrides from `localStorage`, discarding unknown or malformed entries. */
export function getStoredColorOverrides(): StoredColorOverrides {
  if (typeof localStorage === 'undefined') {
    return { light: {}, dark: {} };
  }

  try {
    const raw = localStorage.getItem(COLORS_STORAGE_KEY);
    if (!raw) return { light: {}, dark: {} };

    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return { light: {}, dark: {} };

    return {
      light: sanitizePalette(parsed.light),
      dark: sanitizePalette(parsed.dark),
    };
  } catch {
    return { light: {}, dark: {} };
  }
}

function saveColorOverrides(overrides: StoredColorOverrides): void {
  if (typeof localStorage === 'undefined') return;

  const hasLight = Object.keys(overrides.light).length > 0;
  const hasDark = Object.keys(overrides.dark).length > 0;

  try {
    if (!hasLight && !hasDark) {
      localStorage.removeItem(COLORS_STORAGE_KEY);
      return;
    }

    const payload: Partial<StoredColorOverrides> = {};
    if (hasLight) payload.light = overrides.light;
    if (hasDark) payload.dark = overrides.dark;

    localStorage.setItem(COLORS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function applyTokenToRoot(key: ColorTokenKey, hex: string | undefined): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  if (hex) {
    root.style.setProperty(`--${key}`, hex);
    if (AUTO_INK_TOKENS.has(key)) {
      root.style.setProperty(`--${key}-ink`, pickContrastInk(hex));
    }
    return;
  }

  root.style.removeProperty(`--${key}`);
  if (AUTO_INK_TOKENS.has(key)) {
    root.style.removeProperty(`--${key}-ink`);
  }
}

/** Returns the built-in default hex for a token in `mode`; throws if `key` is unknown. */
export function getDefaultColor(mode: ResolvedColorMode, key: ColorTokenKey): string {
  const token = TOKEN_MAP.get(key);
  if (!token) {
    throw new Error(`Unknown color token: ${key}`);
  }
  return token[mode];
}

/** Returns the active hex for a token (stored override if set, otherwise built-in default). */
export function getEffectiveColor(mode: ResolvedColorMode, key: ColorTokenKey): string {
  const overrides = getStoredColorOverrides();
  return overrides[mode][key] ?? getDefaultColor(mode, key);
}

/** Returns the effective `--canvas` hex for syncing `<meta name="theme-color">`. */
export function getEffectiveCanvas(mode: ResolvedColorMode): string {
  return getEffectiveColor(mode, 'canvas');
}

/**
 * Subscribes to same-tab override mutations and syncs.
 *
 * @returns Cleanup function that unsubscribes the listener.
 */
export function subscribeColors(listener: ColorListener): () => void {
  colorListeners.add(listener);
  return () => {
    colorListeners.delete(listener);
  };
}

/** Applies stored overrides for `mode` to `<html>`, clears opposite-mode inline styles, and notifies subscribers. */
export function syncThemeColors(mode: ResolvedColorMode): void {
  const overrides = getStoredColorOverrides();
  const palette = overrides[mode];
  for (const token of COLOR_TOKENS) {
    applyTokenToRoot(token.key, palette[token.key]);
  }
  notifyColorListeners(overrides);
}

/**
 * Persists and optionally applies a single token override.
 *
 * Prunes the key when reset to its default hex, and recalculates `accent-ink`
 * automatically whenever `accent` changes.
 *
 * @example
 * setColorToken('dark', 'accent', '#38bdf8');
 */
export function setColorToken(
  mode: ResolvedColorMode,
  key: ColorTokenKey,
  hex: string,
  applyNow = true,
): StoredColorOverrides {
  const normalized = normalizeHex(hex);
  const overrides = getStoredColorOverrides();
  if (!normalized) return overrides;

  const defaultHex = getDefaultColor(mode, key);
  if (normalized === defaultHex) {
    delete overrides[mode][key];
    if (applyNow) applyTokenToRoot(key, undefined);

    if (key === 'accent') {
      delete overrides[mode]['accent-ink'];
      if (applyNow) applyTokenToRoot('accent-ink', undefined);
    }

    saveColorOverrides(overrides);
    notifyColorListeners(overrides);
    return overrides;
  }

  overrides[mode][key] = normalized;
  if (applyNow) applyTokenToRoot(key, normalized);

  if (key === 'accent') {
    const autoInk = pickContrastInk(normalized);
    const defaultInk = getDefaultColor(mode, 'accent-ink');
    if (autoInk === defaultInk) {
      delete overrides[mode]['accent-ink'];
      if (applyNow) applyTokenToRoot('accent-ink', undefined);
    } else {
      overrides[mode]['accent-ink'] = autoInk;
      if (applyNow) applyTokenToRoot('accent-ink', autoInk);
    }
  }

  saveColorOverrides(overrides);
  notifyColorListeners(overrides);
  return overrides;
}

/**
 * Applies a transient CSSOM preview without writing to `localStorage` or
 * broadcasting to listeners (pair with debounced `setColorToken` during color-picker drag).
 */
export function previewColorToken(key: ColorTokenKey, hex: string): void {
  const normalized = normalizeHex(hex);
  if (!normalized) return;
  applyTokenToRoot(key, normalized);
  if (key === 'accent') {
    applyTokenToRoot('accent-ink', pickContrastInk(normalized));
  }
}

/**
 * Persists and applies multiple token overrides in a single read/serialize/write/broadcast cycle.
 */
export function setColorTokens(
  mode: ResolvedColorMode,
  entries: Partial<Record<ColorTokenKey, string>>,
  applyNow = true,
): StoredColorOverrides {
  const overrides = getStoredColorOverrides();

  for (const [rawKey, rawHex] of Object.entries(entries)) {
    if (!rawHex || rawKey === 'accent-ink') continue;
    const key = rawKey as ColorTokenKey;
    const normalized = normalizeHex(rawHex);
    if (!normalized) continue;

    if (normalized === getDefaultColor(mode, key)) {
      delete overrides[mode][key];
      if (applyNow) applyTokenToRoot(key, undefined);
    } else {
      overrides[mode][key] = normalized;
      if (applyNow) applyTokenToRoot(key, normalized);
    }
  }

  const explicitAccentInk = entries['accent-ink'] ? normalizeHex(entries['accent-ink']) : null;
  const accentHex = entries.accent ? normalizeHex(entries.accent) : null;
  if (explicitAccentInk || accentHex) {
    const resolvedInk =
      explicitAccentInk ??
      (accentHex ? pickContrastInk(accentHex) : getDefaultColor(mode, 'accent-ink'));
    if (resolvedInk === getDefaultColor(mode, 'accent-ink')) {
      delete overrides[mode]['accent-ink'];
      if (applyNow) applyTokenToRoot('accent-ink', undefined);
    } else {
      overrides[mode]['accent-ink'] = resolvedInk;
      if (applyNow) applyTokenToRoot('accent-ink', resolvedInk);
    }
  }

  saveColorOverrides(overrides);
  notifyColorListeners(overrides);
  return overrides;
}

/** Resets a single token override (plus `accent-ink` when resetting `accent`). */
export function resetColorToken(
  mode: ResolvedColorMode,
  key: ColorTokenKey,
  applyNow = true,
): StoredColorOverrides {
  const overrides = getStoredColorOverrides();
  const hasKey = Object.hasOwn(overrides[mode], key);
  const hasAccentInk = key === 'accent' && Object.hasOwn(overrides[mode], 'accent-ink');
  if (!hasKey && !hasAccentInk) return overrides;

  delete overrides[mode][key];
  if (applyNow) applyTokenToRoot(key, undefined);

  if (key === 'accent') {
    delete overrides[mode]['accent-ink'];
    if (applyNow) applyTokenToRoot('accent-ink', undefined);
  }

  saveColorOverrides(overrides);
  notifyColorListeners(overrides);
  return overrides;
}

/** Clears all custom overrides for a single mode (`'light'` or `'dark'`). */
export function resetModeColors(mode: ResolvedColorMode, applyNow = true): StoredColorOverrides {
  const overrides = getStoredColorOverrides();
  overrides[mode] = {};
  saveColorOverrides(overrides);

  if (applyNow) {
    for (const token of COLOR_TOKENS) {
      applyTokenToRoot(token.key, undefined);
    }
  }

  notifyColorListeners(overrides);
  return overrides;
}

/** Clears all custom overrides across both light and dark modes. */
export function resetAllColors(): StoredColorOverrides {
  const empty: StoredColorOverrides = { light: {}, dark: {} };
  saveColorOverrides(empty);

  for (const token of COLOR_TOKENS) {
    applyTokenToRoot(token.key, undefined);
  }

  notifyColorListeners(empty);
  return empty;
}
