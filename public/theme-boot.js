/**
 * Blocking `<head>` theme bootstrap script.
 *
 * Applies `.light`/`.dark`, saved CSS custom properties, and `<meta name="theme-color">`
 * before first paint to prevent FOUC. External and CSP-safe (no `eval`, validated `#rrggbb`
 * CSSOM writes only).
 *
 * SYNC INVARIANT: Keep `THEME_KEY`, `COLORS_KEY`, `DEFAULT_CANVAS`, `EDITABLE_TOKENS`,
 * and the `0.3291` APCA crossover in sync with `src/client/app.css`,
 * `src/client/shared/ui/color-tokens.ts`, and `src/client/shared/ui/theme-init.ts`.
 */
(() => {
  const THEME_KEY = 'theme-mode';
  const COLORS_KEY = 'theme-colors';
  const DEFAULT_CANVAS = { light: '#fafafa', dark: '#101010' };

  const EDITABLE_TOKENS = [
    'canvas',
    'surface',
    'ink',
    'ink-muted',
    'border',
    'accent',
    'accent-ink',
    'success',
    'warning',
    'danger',
    'info',
  ];

  // Semantic tokens whose `*-ink` foreground is auto-computed (`accent-ink` is user-editable).
  const AUTO_INK_TOKENS = new Set(['success', 'warning', 'danger', 'info']);
  const HEX_RE = /^#[0-9a-f]{6}$/i;

  /**
   * Returns whichever ink (`#101010` or `#fafafa`) yields higher APCA perceptual contrast.
   * @param {string} hex Validated `#rrggbb` color.
   * @returns {'#101010' | '#fafafa'}
   */
  const pickContrastInk = (hex) => {
    const r = (Number.parseInt(hex.slice(1, 3), 16) / 255) ** 2.4;
    const g = (Number.parseInt(hex.slice(3, 5), 16) / 255) ** 2.4;
    const b = (Number.parseInt(hex.slice(5, 7), 16) / 255) ** 2.4;
    const luminance = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;

    return luminance >= 0.3291 ? '#101010' : '#fafafa';
  };

  /**
   * Checks whether an untrusted value is a plain object.
   * @param {unknown} value
   * @returns {boolean}
   */
  const isPlainObject = (value) =>
    Boolean(value) && typeof value === 'object' && !Array.isArray(value);

  const getValidHex = (palette, key) => {
    if (!isPlainObject(palette) || !Object.hasOwn(palette, key)) return null;
    const value = palette[key];
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return HEX_RE.test(trimmed) ? trimmed.toLowerCase() : null;
  };

  const root = document.documentElement;

  // 1. Resolve stored mode (`'system' | 'light' | 'dark'`) and apply root class.
  let mode = 'system';
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      mode = saved;
    }
  } catch {
    // Ignore restricted storage environments (private browsing / sandboxed iframes).
  }

  const prefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved = mode === 'dark' || (mode === 'system' && prefersDark) ? 'dark' : 'light';

  root.classList.toggle('dark', resolved === 'dark');
  root.classList.toggle('light', resolved === 'light');
  root.style.colorScheme = resolved;

  // 2. Restore validated CSS variable overrides for the active mode.
  let lightCanvas = DEFAULT_CANVAS.light;
  let darkCanvas = DEFAULT_CANVAS.dark;

  try {
    const raw = localStorage.getItem(COLORS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const isObj = isPlainObject(parsed);
      const lightPalette = isObj && Object.hasOwn(parsed, 'light') ? parsed.light : null;
      const darkPalette = isObj && Object.hasOwn(parsed, 'dark') ? parsed.dark : null;

      lightCanvas = getValidHex(lightPalette, 'canvas') ?? DEFAULT_CANVAS.light;
      darkCanvas = getValidHex(darkPalette, 'canvas') ?? DEFAULT_CANVAS.dark;

      const activePalette = resolved === 'dark' ? darkPalette : lightPalette;
      if (isPlainObject(activePalette)) {
        for (const key of EDITABLE_TOKENS) {
          const hex = getValidHex(activePalette, key);
          if (!hex) continue;

          root.style.setProperty(`--${key}`, hex);
          if (AUTO_INK_TOKENS.has(key)) {
            root.style.setProperty(`--${key}-ink`, pickContrastInk(hex));
          }
        }
      }
    }
  } catch {
    // Fall back to `app.css` defaults if stored JSON is malformed or blocked.
  }

  // 3. Paint active canvas immediately via CSSOM (CSP-safe) and sync `<meta name="theme-color">`.
  const activeCanvas = resolved === 'dark' ? darkCanvas : lightCanvas;
  root.style.backgroundColor = activeCanvas;
  const lightMeta = document.querySelector(
    'meta[name="theme-color"][media="(prefers-color-scheme: light)"]',
  );
  const darkMeta = document.querySelector(
    'meta[name="theme-color"][media="(prefers-color-scheme: dark)"]',
  );

  if (lightMeta && darkMeta) {
    lightMeta.setAttribute('content', mode === 'system' ? lightCanvas : activeCanvas);
    darkMeta.setAttribute('content', mode === 'system' ? darkCanvas : activeCanvas);
  } else {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', activeCanvas);
  }
})();
