import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface RegisterSwOptions {
  immediate?: boolean;
  onNeedRefresh?: () => void;
  onOfflineReady?: () => void;
  onRegisterError?: (error: unknown) => void;
  onRegisteredSW?: (
    swUrl: string,
    registration: { installing: unknown; update: () => Promise<void> } | undefined,
  ) => void;
}

const updateSwSpy = vi.fn<(reloadPage?: boolean) => Promise<void>>();
let capturedSwOptions: RegisterSwOptions | null = null;

vi.mock('virtual:pwa-register', () => ({
  registerSW(options: RegisterSwOptions) {
    capturedSwOptions = options;
    return updateSwSpy;
  },
}));

describe('pwa-install lifecycle', () => {
  let windowListeners: Map<string, Set<(event: unknown) => void>>;
  let docListeners: Map<string, Set<() => void>>;
  let visibilityState: 'visible' | 'hidden';
  let onLine: boolean;
  let standalone: boolean;

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    updateSwSpy.mockReset().mockResolvedValue(undefined);
    capturedSwOptions = null;
    windowListeners = new Map();
    docListeners = new Map();
    visibilityState = 'visible';
    onLine = true;
    standalone = false;

    vi.stubGlobal('window', {
      matchMedia(query: string) {
        return { matches: query.includes('standalone') ? standalone : false };
      },
      addEventListener(type: string, listener: (event: unknown) => void) {
        let set = windowListeners.get(type);
        if (!set) {
          set = new Set();
          windowListeners.set(type, set);
        }
        set.add(listener);
      },
      location: { reload: vi.fn() },
    });

    vi.stubGlobal('document', {
      get visibilityState() {
        return visibilityState;
      },
      addEventListener(type: string, listener: () => void) {
        let set = docListeners.get(type);
        if (!set) {
          set = new Set();
          docListeners.set(type, set);
        }
        set.add(listener);
      },
    });

    vi.stubGlobal('navigator', {
      get onLine() {
        return onLine;
      },
      serviceWorker: {},
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('captures beforeinstallprompt, handles user acceptance, and reacts to appinstalled', async () => {
    const {
      canInstallPwa,
      initPwaAutoUpdate,
      isPwaInstalled,
      promptPwaInstall,
      subscribePwaInstall,
    } = await import('$shared/ui/pwa-install');

    const states: Array<{ canInstall: boolean; installed: boolean }> = [];
    const unsubscribe = subscribePwaInstall((state) => states.push(state));

    initPwaAutoUpdate();
    expect(canInstallPwa()).toBe(false);
    expect(isPwaInstalled()).toBe(false);
    expect(await promptPwaInstall()).toBe('unavailable');

    const preventDefault = vi.fn();
    const prompt = vi.fn().mockResolvedValue(undefined);
    const installEvent = {
      preventDefault,
      prompt,
      platforms: ['web'],
      userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' }),
    };

    for (const listener of windowListeners.get('beforeinstallprompt') ?? []) {
      listener(installEvent);
    }

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(canInstallPwa()).toBe(true);

    const outcome = await promptPwaInstall();
    expect(outcome).toBe('accepted');
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(canInstallPwa()).toBe(false);
    expect(isPwaInstalled()).toBe(true);
    expect(states.at(-1)).toEqual({ canInstall: false, installed: true });

    for (const listener of windowListeners.get('appinstalled') ?? []) {
      listener({});
    }
    expect(isPwaInstalled()).toBe(true);
    unsubscribe();
  });

  it('emits update/offline-ready notifications, tracks register errors, and throttles update polling', async () => {
    const { getRecentTelemetry } = await import('$shared/telemetry');
    const {
      applyPwaUpdate,
      initPwaAutoUpdate,
      isPwaOfflineReady,
      isPwaUpdateAvailable,
      subscribePwaOfflineReady,
      subscribePwaUpdate,
    } = await import('$shared/ui/pwa-install');

    const onUpdate = vi.fn();
    const onOfflineReady = vi.fn();
    const unsubUpdate = subscribePwaUpdate(onUpdate);
    const unsubOffline = subscribePwaOfflineReady(onOfflineReady);

    initPwaAutoUpdate();
    expect(capturedSwOptions).not.toBeNull();

    capturedSwOptions?.onNeedRefresh?.();
    expect(isPwaUpdateAvailable()).toBe(true);
    expect(onUpdate).toHaveBeenCalledTimes(1);

    await applyPwaUpdate();
    expect(updateSwSpy).toHaveBeenCalledWith(true);

    capturedSwOptions?.onOfflineReady?.();
    expect(isPwaOfflineReady()).toBe(true);
    expect(onOfflineReady).toHaveBeenCalledTimes(1);

    capturedSwOptions?.onRegisterError?.(new Error('SW failed'));
    expect(getRecentTelemetry().at(-1)?.metadata?.context).toBe('pwa_sw_register');

    const update = vi.fn().mockResolvedValue(undefined);
    capturedSwOptions?.onRegisteredSW?.('/sw.js', { installing: null, update });

    vi.advanceTimersByTime(2 * 60 * 1000);
    for (const listener of docListeners.get('visibilitychange') ?? []) listener();
    expect(update).not.toHaveBeenCalled();

    vi.advanceTimersByTime(4 * 60 * 1000);
    for (const listener of docListeners.get('visibilitychange') ?? []) listener();
    expect(update).toHaveBeenCalledTimes(1);

    onLine = false;
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(update).toHaveBeenCalledTimes(1);

    onLine = true;
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(update).toHaveBeenCalledTimes(2);

    unsubUpdate();
    unsubOffline();
  });
});
