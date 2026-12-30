/**
 * SSR-safe platform detection for OS-accurate keyboard shortcut hints
 * and iOS Safari PWA install guidance.
 */

interface NavigatorWithUAData extends Navigator {
  readonly userAgentData?: {
    readonly platform?: string;
  };
}

/** Returns `true` on macOS, iPadOS, or iOS. */
export function isApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false;

  const nav = navigator as NavigatorWithUAData;
  const uaPlatform = nav.userAgentData?.platform ?? '';
  if (uaPlatform) {
    return /mac|iphone|ipad|ipod/i.test(uaPlatform);
  }

  return /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent);
}

/** Returns `true` on iOS/iPadOS Safari where `beforeinstallprompt` is unsupported. */
export function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;

  const ua = navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isWebKit = /WebKit/i.test(ua);
  const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);

  return isIos && isWebKit && !isOtherIosBrowser;
}

/** Primary command modifier label (`'⌘'` on Apple platforms, `'Ctrl'` otherwise). */
export function getModKeyLabel(): '⌘' | 'Ctrl' {
  return isApplePlatform() ? '⌘' : 'Ctrl';
}

/** Secondary navigation modifier label (`'⌥'` on Apple platforms, `'Alt'` otherwise). */
export function getAltKeyLabel(): '⌥' | 'Alt' {
  return isApplePlatform() ? '⌥' : 'Alt';
}

/** Formatted Command Palette shortcut hint (`'⌘K'` or `'Ctrl+K'`). */
export function getCommandPaletteShortcut(): string {
  return isApplePlatform() ? '⌘K' : 'Ctrl+K';
}
