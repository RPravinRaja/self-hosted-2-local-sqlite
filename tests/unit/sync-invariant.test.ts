import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { COLOR_TOKENS, COLORS_STORAGE_KEY } from '$shared/ui/color-tokens';
import { THEME_STORAGE_KEY } from '$shared/ui/theme-init';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const readProjectFile = (relPath: string): string => readFileSync(join(ROOT, relPath), 'utf8');

describe('theme sync invariants', () => {
  const appCss = readProjectFile('src/client/app.css');
  const colorTokensTs = readProjectFile('src/client/shared/ui/color-tokens.ts');
  const themeBootJs = readProjectFile('public/theme-boot.js');
  const indexHtml = readProjectFile('index.html');

  it('keeps all 11 editable token defaults identical between app.css and color-tokens.ts', () => {
    const cssTokens = new Map<string, { light: string; dark: string }>();
    const tokenRe = /--([a-z-]+):\s*light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)/gi;

    for (const match of appCss.matchAll(tokenRe)) {
      const key = match[1];
      const light = match[2]?.toLowerCase();
      const dark = match[3]?.toLowerCase();
      if (key && light && dark) {
        cssTokens.set(key, { light, dark });
      }
    }

    for (const token of COLOR_TOKENS) {
      expect(cssTokens.get(token.key), `Missing or mismatched CSS token --${token.key}`).toEqual({
        light: token.light.toLowerCase(),
        dark: token.dark.toLowerCase(),
      });
    }
  });

  it('keeps storage keys, editable token list, canvas defaults, and luminance crossover synced with theme-boot.js', () => {
    const themeKeyMatch = themeBootJs.match(/const THEME_KEY = '([^']+)';/);
    const colorsKeyMatch = themeBootJs.match(/const COLORS_KEY = '([^']+)';/);
    const canvasMatch = themeBootJs.match(
      /const DEFAULT_CANVAS = \{\s*light:\s*'(#[0-9a-f]{6})',\s*dark:\s*'(#[0-9a-f]{6})'\s*\};/i,
    );
    const editableBlockMatch = themeBootJs.match(/const EDITABLE_TOKENS = \[([\s\S]*?)\];/);

    expect(themeKeyMatch?.[1]).toBe(THEME_STORAGE_KEY);
    expect(colorsKeyMatch?.[1]).toBe(COLORS_STORAGE_KEY);

    const canvasToken = COLOR_TOKENS.find((t) => t.key === 'canvas');
    expect(canvasToken).toBeDefined();
    expect(canvasMatch?.[1]?.toLowerCase()).toBe(canvasToken?.light.toLowerCase());
    expect(canvasMatch?.[2]?.toLowerCase()).toBe(canvasToken?.dark.toLowerCase());

    const bootTokens = Array.from(editableBlockMatch?.[1]?.matchAll(/'([a-z-]+)'/g) ?? []).map(
      (match) => match[1],
    );
    expect(bootTokens).toEqual(COLOR_TOKENS.map((t) => t.key));

    const tsCrossover = colorTokensTs.match(/apcaLuminance\(normalized\)\s*>=\s*([0-9.]+)/)?.[1];
    const bootCrossover = themeBootJs.match(/luminance\s*>=\s*([0-9.]+)/)?.[1];
    expect(tsCrossover).toBe('0.3291');
    expect(bootCrossover).toBe(tsCrossover);
  });

  it('keeps index.html theme-color meta defaults aligned with canvas tokens', () => {
    const canvasToken = COLOR_TOKENS.find((t) => t.key === 'canvas');
    const lightMeta = indexHtml.match(
      /<meta name="theme-color" media="\(prefers-color-scheme: light\)" content="(#[0-9a-f]{6})"\s*\/>/i,
    )?.[1];
    const darkMeta = indexHtml.match(
      /<meta name="theme-color" media="\(prefers-color-scheme: dark\)" content="(#[0-9a-f]{6})"\s*\/>/i,
    )?.[1];

    expect(lightMeta?.toLowerCase()).toBe(canvasToken?.light.toLowerCase());
    expect(darkMeta?.toLowerCase()).toBe(canvasToken?.dark.toLowerCase());
  });
});
