import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getAltKeyLabel,
  getCommandPaletteShortcut,
  getModKeyLabel,
  isApplePlatform,
  isIosSafari,
} from '$shared/ui/platform';

describe('platform helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns non-Apple defaults safely when navigator is unavailable (SSR)', () => {
    vi.stubGlobal('navigator', undefined);

    expect(isApplePlatform()).toBe(false);
    expect(isIosSafari()).toBe(false);
    expect(getModKeyLabel()).toBe('Ctrl');
    expect(getAltKeyLabel()).toBe('Alt');
    expect(getCommandPaletteShortcut()).toBe('Ctrl+K');
  });

  it('detects Apple platforms via userAgentData and platform fallback', () => {
    vi.stubGlobal('navigator', {
      userAgentData: { platform: 'macOS' },
      platform: 'Win32',
      userAgent: 'Mozilla/5.0',
    });

    expect(isApplePlatform()).toBe(true);
    expect(getModKeyLabel()).toBe('⌘');
    expect(getAltKeyLabel()).toBe('⌥');
    expect(getCommandPaletteShortcut()).toBe('⌘K');

    vi.stubGlobal('navigator', {
      platform: 'Linux x86_64',
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
    });

    expect(isApplePlatform()).toBe(false);
    expect(getCommandPaletteShortcut()).toBe('Ctrl+K');
  });

  it('detects iOS and iPadOS Safari while excluding third-party iOS browsers', () => {
    vi.stubGlobal('navigator', {
      platform: 'iPhone',
      maxTouchPoints: 5,
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    });
    expect(isIosSafari()).toBe(true);

    vi.stubGlobal('navigator', {
      platform: 'MacIntel',
      maxTouchPoints: 5,
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
    });
    expect(isIosSafari()).toBe(true);

    vi.stubGlobal('navigator', {
      platform: 'iPhone',
      maxTouchPoints: 5,
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1',
    });
    expect(isIosSafari()).toBe(false);
  });
});
