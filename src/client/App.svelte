<!--
  Root application shell: skip link, route announcer, responsive side navigation (`SideNav`),
  auto-hiding quick-navigation pill (`OverflowPillBar`), History API route switch,
  `<svelte:boundary>` crash recovery, Command Palette (`Ctrl+K` / `⌘K`), Shortcuts (`?`), Toaster, and footer.
-->
<script lang="ts">
  import CommandPalette from '$shared/components/CommandPalette.svelte';
  import OverflowPillBar, { type OverflowPillItem } from '$shared/components/OverflowPillBar.svelte';
  import PwaStatusBadge from '$shared/components/PwaStatusBadge.svelte';
  import ShortcutsDialog from '$shared/components/ShortcutsDialog.svelte';
  import SideNav from '$shared/components/SideNav.svelte';
  import ThemeToggle from '$shared/components/ThemeToggle.svelte';
  import Toaster from '$shared/components/Toaster.svelte';
  import { trackError } from '$shared/telemetry';
  import { getCommandPaletteShortcut } from '$shared/ui/platform';
  import {
    applyPwaUpdate,
    isPwaOfflineReady,
    isPwaUpdateAvailable,
    subscribePwaOfflineReady,
    subscribePwaUpdate,
  } from '$shared/ui/pwa-install';
  import {
    getQuickNavItem,
    getStoredQuickNavIds,
    getStoredShowTopTheme,
    QUICK_NAV_STORAGE_KEY,
    QUICK_NAV_THEME_STORAGE_KEY,
    type QuickNavId,
    resolveQuickNavItems,
    type SettingsSectionId,
    subscribeQuickNav,
    subscribeTopTheme,
  } from '$shared/ui/quick-nav';
  import {
    getPageScrollKey,
    getSavedPageScroll,
    savePageScroll,
  } from '$shared/ui/scroll-memory';
  import { showToast } from '$shared/ui/toast';
  import Landing from './pages/Landing.svelte';
  import Licenses from './pages/Licenses.svelte';
  import NotFound from './pages/NotFound.svelte';
  import Privacy from './pages/Privacy.svelte';
  import Refunds from './pages/Refunds.svelte';
  import Settings from './pages/Settings.svelte';
  import Support from './pages/Support.svelte';
  import Terms from './pages/Terms.svelte';
  import Workspace from './pages/Workspace.svelte';
  import {
    getCurrentPath,
    handleRouteClick,
    matchRoute,
    navigate,
    ROUTE_PATHS,
    type RouteId,
    subscribeRoute,
  } from './router';

  const DESKTOP_MEDIA = '(min-width: 1024px)';
  const searchShortcut = getCommandPaletteShortcut();

  const VALID_SETTINGS_SECTIONS: ReadonlySet<SettingsSectionId> = new Set([
    'all',
    'appearance',
    'colors',
    'quick-nav',
    'data',
    'privacy',
  ]);

  function readSettingsSectionFromUrl(): SettingsSectionId {
    if (typeof window === 'undefined') return 'all';
    const raw = new URLSearchParams(window.location.search).get('section');
    return raw && VALID_SETTINGS_SECTIONS.has(raw as SettingsSectionId)
      ? (raw as SettingsSectionId)
      : 'all';
  }

  function buildSettingsHref(section: SettingsSectionId): string {
    return section === 'all' ? ROUTE_PATHS.settings : `${ROUTE_PATHS.settings}?section=${section}`;
  }

  let pathname = $state(getCurrentPath());
  const activeRoute = $derived<RouteId>(matchRoute(pathname));

  let sidebarOpen = $state(false);
  let settingsSection = $state<SettingsSectionId>(
    matchRoute(getCurrentPath()) === 'settings' ? readSettingsSectionFromUrl() : 'all',
  );
  let commandPaletteOpen = $state(false);
  let shortcutsOpen = $state(false);
  let routeAnnouncement = $state('');
  let hasMountedRoute = false;

  let headerEl = $state<HTMLElement | null>(null);
  let pillEl = $state<HTMLDivElement | null>(null);
  let leftControlsEl = $state<HTMLDivElement | null>(null);
  let themeControlsEl = $state<HTMLDivElement | null>(null);
  let proximityEl = $state<HTMLDivElement | null>(null);
  let wakeEl = $state<HTMLDivElement | null>(null);

  let headerExpanded = $state(false);
  let headerHidden = $state(false);
  let quickNavExpanded = $state(false);
  let quickNavBudget = $state<number | undefined>(undefined);
  let resetHeaderOnRoute: (() => void) | null = null;

  let quickNavIds = $state<QuickNavId[]>(getStoredQuickNavIds());
  let showTopTheme = $state<boolean>(getStoredShowTopTheme());
  const quickNavDefs = $derived(resolveQuickNavItems(quickNavIds));

  const hasPinnedActiveSettingsSection = $derived(
    activeRoute === 'settings' &&
      quickNavDefs.some(
        (item) => item.route === 'settings' && item.settingsSection === settingsSection,
      ),
  );

  const quickNavItems = $derived<OverflowPillItem[]>(
    quickNavDefs.map((item) => {
      let isActive = false;
      if (item.settingsSection) {
        isActive = activeRoute === 'settings' && settingsSection === item.settingsSection;
      } else if (item.route === 'settings') {
        isActive =
          activeRoute === 'settings' &&
          (settingsSection === 'all' || !hasPinnedActiveSettingsSection);
      } else {
        isActive = activeRoute === item.route;
      }

      return {
        id: item.id,
        label: item.label,
        href: item.settingsSection ? buildSettingsHref(item.settingsSection) : item.href,
        active: isActive,
      };
    }),
  );

  const FOOTER_NAV: ReadonlyArray<{ readonly label: string; readonly href: string }> = [
    { label: 'Privacy', href: ROUTE_PATHS.privacy },
    { label: 'Terms', href: ROUTE_PATHS.terms },
    { label: 'Refunds', href: ROUTE_PATHS.refunds },
    { label: 'Licenses', href: ROUTE_PATHS.licenses },
    { label: 'Support', href: ROUTE_PATHS.support },
  ];

  const TOP_ALIGNED_ROUTES: ReadonlySet<RouteId> = new Set([
    'settings',
    'privacy',
    'terms',
    'refunds',
    'licenses',
    'support',
  ]);
  const isTopAligned = $derived(TOP_ALIGNED_ROUTES.has(activeRoute));

  const activeScrollKey = $derived(getPageScrollKey(pathname, settingsSection));
  let trackedScrollKey = '';
  let restoringScroll = false;
  let scrollRestoreToken = 0;

  function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return (
      target.isContentEditable ||
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT'
    );
  }

  function closeMobileSidebar(): void {
    const isDesktop =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia(DESKTOP_MEDIA).matches;
    if (!isDesktop) {
      sidebarOpen = false;
    }
  }

  // Syncs `document.title`, Settings section query param, `navigate()`, and `popstate`.
  $effect(() =>
    subscribeRoute((nextPath) => {
      pathname = nextPath;
      if (matchRoute(nextPath) === 'settings') {
        settingsSection = readSettingsSectionFromUrl();
      }
      quickNavExpanded = false;
      resetHeaderOnRoute?.();
    }),
  );

  // Announce SPA page changes to screen readers (skip initial mount).
  $effect(() => {
    const currentPath = pathname;
    if (!hasMountedRoute) {
      hasMountedRoute = true;
      return;
    }
    if (typeof document !== 'undefined' && currentPath) {
      routeAnnouncement = document.title;
    }
  });

  // Global keyboard shortcuts: Ctrl/Cmd+K (Command Palette), ? (Shortcuts), Alt/Opt+1/2/3 (Routes).
  $effect(() => {
    if (typeof window === 'undefined') return;

    const onKeyDown = (event: KeyboardEvent): void => {
      // Avoid stacking modals or navigating behind an active confirmation dialog.
      const hasBlockingDialog =
        !commandPaletteOpen &&
        !shortcutsOpen &&
        typeof document !== 'undefined' &&
        document.querySelector('dialog[open]') !== null;
      if (hasBlockingDialog) return;

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        const nextOpen = !commandPaletteOpen;
        shortcutsOpen = false;
        if (nextOpen) closeMobileSidebar();
        commandPaletteOpen = nextOpen;
        return;
      }

      if (isEditableTarget(event.target)) return;

      if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (commandPaletteOpen) return;
        event.preventDefault();
        const nextOpen = !shortcutsOpen;
        if (nextOpen) closeMobileSidebar();
        shortcutsOpen = nextOpen;
        return;
      }

      // Use `event.code` so macOS Option+1/2/3 (`¡`/`™`/`£`) works identically across platforms.
      if (
        !commandPaletteOpen &&
        !shortcutsOpen &&
        event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        if (event.code === 'Digit1') {
          event.preventDefault();
          navigate(ROUTE_PATHS.landing);
        } else if (event.code === 'Digit2') {
          event.preventDefault();
          navigate(ROUTE_PATHS.workspace);
        } else if (event.code === 'Digit3') {
          event.preventDefault();
          settingsSection = 'all';
          navigate(ROUTE_PATHS.settings);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Surface waiting Service Worker updates and one-time offline readiness via Toaster.
  $effect(() => {
    const showUpdateToast = (): void => {
      showToast('Update available', {
        id: 'pwa-update',
        tone: 'info',
        durationMs: 0,
        action: {
          label: 'Reload',
          onClick: () => {
            void applyPwaUpdate();
          },
        },
      });
    };

    const showOfflineReadyToast = (): void => {
      showToast('Ready to work offline', {
        id: 'pwa-offline-ready',
        tone: 'info',
      });
    };

    if (isPwaUpdateAvailable()) {
      showUpdateToast();
    }
    if (isPwaOfflineReady()) {
      showOfflineReadyToast();
    }

    const unsubscribeUpdate = subscribePwaUpdate(showUpdateToast);
    const unsubscribeOfflineReady = subscribePwaOfflineReady(showOfflineReadyToast);

    return () => {
      unsubscribeUpdate();
      unsubscribeOfflineReady();
    };
  });

  // Take over browser back/forward scroll restoration and flush the active scroll offset on tab hide/close.
  $effect(() => {
    if (typeof window === 'undefined') return;

    const prevRestoration =
      'scrollRestoration' in window.history ? window.history.scrollRestoration : null;
    if (prevRestoration !== null) {
      window.history.scrollRestoration = 'manual';
    }

    const flushCurrentScroll = (): void => {
      if (trackedScrollKey && !restoringScroll) {
        savePageScroll(trackedScrollKey, Math.max(0, window.scrollY), true);
      }
    };

    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden') {
        flushCurrentScroll();
      }
    };

    window.addEventListener('pagehide', flushCurrentScroll);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      flushCurrentScroll();
      window.removeEventListener('pagehide', flushCurrentScroll);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (prevRestoration !== null && 'scrollRestoration' in window.history) {
        window.history.scrollRestoration = prevRestoration;
      }
    };
  });

  // Save the outgoing page's exact scroll offset BEFORE Svelte swaps the DOM.
  $effect.pre(() => {
    const nextKey = activeScrollKey;
    if (nextKey === trackedScrollKey) return;

    if (trackedScrollKey && !restoringScroll && typeof window !== 'undefined') {
      savePageScroll(trackedScrollKey, Math.max(0, window.scrollY), true);
    }

    restoringScroll = true;
    trackedScrollKey = nextKey;
  });

  // Restore the incoming page's saved scroll offset AFTER Svelte mounts its DOM.
  $effect(() => {
    const targetKey = activeScrollKey;
    const targetY = getSavedPageScroll(targetKey);
    const token = ++scrollRestoreToken;

    if (typeof window === 'undefined') return;

    let raf1 = 0;
    let raf2 = 0;

    const applyScroll = (): void => {
      window.scrollTo(0, targetY);
    };

    applyScroll();

    raf1 = window.requestAnimationFrame(() => {
      if (token !== scrollRestoreToken) return;
      if (Math.abs(window.scrollY - targetY) > 1) {
        applyScroll();
      }
      resetHeaderOnRoute?.();

      // Wait one more frame so the synthetic `scroll` event settles before re-enabling tracking.
      raf2 = window.requestAnimationFrame(() => {
        if (token !== scrollRestoreToken) return;
        restoringScroll = false;
      });
    });

    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  });

  // Syncs user-customized top quick-nav items and theme toggle within the tab and across tabs.
  $effect(() => {
    quickNavIds = getStoredQuickNavIds();
    showTopTheme = getStoredShowTopTheme();

    const unsubscribeQuickNav = subscribeQuickNav((next) => {
      quickNavIds = next;
    });
    const unsubscribeTopTheme = subscribeTopTheme((next) => {
      showTopTheme = next;
    });

    const onStorage = (event: StorageEvent): void => {
      if (event.key === null || event.key === QUICK_NAV_STORAGE_KEY) {
        quickNavIds = getStoredQuickNavIds();
      }
      if (event.key === null || event.key === QUICK_NAV_THEME_STORAGE_KEY) {
        showTopTheme = getStoredShowTopTheme();
      }
    };

    window.addEventListener('storage', onStorage);
    return () => {
      unsubscribeQuickNav();
      unsubscribeTopTheme();
      window.removeEventListener('storage', onStorage);
    };
  });

  // Collapse an expanded sidebar if the viewport shrinks below desktop (`1024px`).
  $effect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(DESKTOP_MEDIA);
    const onChange = (event: MediaQueryListEvent): void => {
      if (!event.matches) sidebarOpen = false;
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  });

  let cachedLeftWidth = 104;
  let cachedThemeWidth = 0;
  let cachedHoverScale = 1;
  let lastCompactViewport: boolean | null = null;

  // Measures hover-safe width for the top quick-nav pills so hovering/scaling never causes horizontal overflow.
  $effect(() => {
    const header = headerEl;
    const proximity = proximityEl;
    const pill = pillEl;
    const includeTheme = showTopTheme;
    const leftEl = leftControlsEl;
    const themeEl = themeControlsEl;
    if (!header) return;

    const recompute = (): void => {
      const totalWidth = Math.floor(header.clientWidth);
      if (totalWidth <= 0) return;

      const isCompact = totalWidth < 640;
      if (lastCompactViewport !== isCompact) {
        lastCompactViewport = isCompact;
        cachedThemeWidth = 0;
        cachedHoverScale = 1;
      }

      if (leftEl && leftEl.offsetWidth > 0) {
        cachedLeftWidth = leftEl.offsetWidth;
      }

      if (includeTheme && themeEl && themeEl.offsetWidth > 0) {
        cachedThemeWidth = Math.max(cachedThemeWidth, themeEl.offsetWidth);
      }

      // Track any CSS hover scale on `.header-pill` and reserve headroom upfront.
      if (pill && pill.offsetWidth > 0) {
        const renderedScale = pill.getBoundingClientRect().width / pill.offsetWidth;
        if (Number.isFinite(renderedScale) && renderedScale > cachedHoverScale) {
          cachedHoverScale = Math.min(renderedScale, 1.25);
        }
      }

      const proximityStyle = proximity ? getComputedStyle(proximity) : null;
      const proximityPaddingX = proximityStyle
        ? (Number.parseFloat(proximityStyle.paddingLeft) || 0) +
          (Number.parseFloat(proximityStyle.paddingRight) || 0)
        : isCompact
          ? 16
          : 48;

      const pillStyle = pill ? getComputedStyle(pill) : null;
      const pillPaddingX = pillStyle
        ? (Number.parseFloat(pillStyle.paddingLeft) || 0) +
          (Number.parseFloat(pillStyle.paddingRight) || 0)
        : isCompact
          ? 12
          : 20;
      const pillBorderX = pillStyle
        ? (Number.parseFloat(pillStyle.borderLeftWidth) || 0) +
          (Number.parseFloat(pillStyle.borderRightWidth) || 0)
        : 2;
      const pillGap = pillStyle
        ? Number.parseFloat(pillStyle.columnGap) || (isCompact ? 6 : 10)
        : isCompact
          ? 6
          : 10;

      // Reserve worst-case hover scale and expanded ThemeToggle width so hover never pushes items past the edge.
      const hoverScale = Math.max(cachedHoverScale, isCompact ? 1.04 : 1.08);
      const maxPillWidth = Math.floor((totalWidth - proximityPaddingX) / hoverScale);

      const minThemeWidth = isCompact ? 104 : 236;
      const themeWidth = includeTheme ? Math.max(cachedThemeWidth, minThemeWidth) : 0;
      const gapCount = includeTheme ? 4 : 2;
      const dividerWidth = includeTheme ? 2 : 1;
      const safetyBuffer = isCompact ? 10 : 16;

      const chromeWidth =
        Math.ceil(pillPaddingX + pillBorderX + pillGap * gapCount) +
        dividerWidth +
        cachedLeftWidth +
        themeWidth +
        safetyBuffer;

      quickNavBudget = Math.max(96, maxPillWidth - chromeWidth);
    };

    recompute();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(recompute);
    observer.observe(header);
    if (leftEl) observer.observe(leftEl);
    if (themeEl) observer.observe(themeEl);

    return () => observer.disconnect();
  });

  // Header lifecycle: touch expand/collapse, scroll headroom (Google pattern), and 10s idle auto-hide.
  $effect(() => {
    const el = proximityEl;
    const wake = wakeEl;
    if (!el) return;

    const INACTIVITY_MS = 10_000;
    const SCROLL_THRESHOLD_PX = 8;
    const TOP_WAKE_PX = 56;

    let lastPointerType = '';
    let isPointerOver = false;
    let suppressWakeClick = false;
    let idleTimer: number | null = null;

    let lastScrollY = Math.max(0, window.scrollY);
    let scrollAnchorY = lastScrollY;
    let lastScrollDir: -1 | 0 | 1 = 0;

    const matchesMedia = (query: string): boolean =>
      typeof window.matchMedia === 'function' && window.matchMedia(query).matches;

    const prefersReducedMotion = (): boolean => matchesMedia('(prefers-reduced-motion: reduce)');
    const isKeyboardFocused = (): boolean => el.querySelector(':focus-visible') !== null;
    const isHovered = (): boolean =>
      matchesMedia('(hover: hover) and (pointer: fine)') &&
      (isPointerOver || el.matches(':hover'));

    const isPinnedOpen = (): boolean =>
      quickNavExpanded || isHovered() || isKeyboardFocused() || prefersReducedMotion();

    const clearIdleTimer = (): void => {
      if (idleTimer !== null) {
        window.clearTimeout(idleTimer);
        idleTimer = null;
      }
    };

    const hideHeader = (): void => {
      clearIdleTimer();
      headerExpanded = false;
      quickNavExpanded = false;
      headerHidden = true;
    };

    const onIdleTimeout = (): void => {
      idleTimer = null;
      if (isPinnedOpen()) return;
      hideHeader();
    };

    const scheduleIdleHide = (): void => {
      clearIdleTimer();
      if (headerHidden || isPinnedOpen()) return;
      idleTimer = window.setTimeout(onIdleTimeout, INACTIVITY_MS);
    };

    const showHeader = (expand = false): void => {
      headerHidden = false;
      if (expand) headerExpanded = true;
      scheduleIdleHide();
    };

    const onPointerEnter = (event: PointerEvent): void => {
      if (event.pointerType === 'touch') return;
      isPointerOver = true;
      clearIdleTimer();
    };

    const onPointerLeave = (event: PointerEvent): void => {
      if (event.pointerType === 'touch') return;
      isPointerOver = false;
      scheduleIdleHide();
    };

    const onWakePointerEnter = (event: PointerEvent): void => {
      if (event.pointerType === 'touch') return;
      showHeader(false);
    };

    const onPointerDown = (event: PointerEvent): void => {
      lastPointerType = event.pointerType;
      scheduleIdleHide();
    };

    const onClickCapture = (event: MouseEvent): void => {
      if (suppressWakeClick) {
        suppressWakeClick = false;
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (event.target instanceof Element && event.target.closest('[data-direct-action]')) {
        return;
      }

      if (headerExpanded || prefersReducedMotion()) return;

      const isTouchLike =
        lastPointerType === 'touch' || matchesMedia('(hover: none), (pointer: coarse)');
      if (!isTouchLike) return;

      event.preventDefault();
      event.stopPropagation();
      showHeader(true);
    };

    const onFocusIn = (): void => {
      if (isKeyboardFocused()) {
        headerHidden = false;
        clearIdleTimer();
      }
    };

    const onFocusOut = (): void => {
      scheduleIdleHide();
    };

    const onWindowPointerDown = (event: PointerEvent): void => {
      suppressWakeClick = false;

      if (headerHidden) {
        if (event.clientY <= TOP_WAKE_PX) {
          const isTouchLike =
            event.pointerType === 'touch' || matchesMedia('(hover: none), (pointer: coarse)');
          if (isTouchLike) suppressWakeClick = true;
          showHeader(isTouchLike);
        }
        return;
      }

      if (
        (headerExpanded || quickNavExpanded) &&
        event.target instanceof Node &&
        !el.contains(event.target)
      ) {
        headerExpanded = false;
        quickNavExpanded = false;
        scheduleIdleHide();
      }
    };

    const onWindowScroll = (): void => {
      const currentY = Math.max(0, window.scrollY);
      if (restoringScroll) {
        lastScrollY = currentY;
        scrollAnchorY = currentY;
        lastScrollDir = 0;
        return;
      }

      if (trackedScrollKey) {
        savePageScroll(trackedScrollKey, currentY);
      }

      if (quickNavExpanded) {
        lastScrollY = currentY;
        scrollAnchorY = currentY;
        lastScrollDir = 0;
        return;
      }

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (currentY > maxScroll) return;

      const step = currentY - lastScrollY;
      if (step === 0) return;

      const dir: -1 | 1 = step > 0 ? 1 : -1;
      if (dir !== lastScrollDir) {
        lastScrollDir = dir;
        scrollAnchorY = lastScrollY;
      }
      lastScrollY = currentY;

      if (currentY <= 12) {
        if (dir === -1) showHeader(false);
        return;
      }

      if (Math.abs(currentY - scrollAnchorY) < SCROLL_THRESHOLD_PX) return;
      scrollAnchorY = currentY;

      // Google headroom pattern: swiping content up (`scrollY` increasing) hides; pulling down (`scrollY` decreasing) reveals.
      if (dir === 1 && currentY > 24) {
        hideHeader();
      } else if (dir === -1) {
        showHeader(false);
      }
    };

    const onWindowKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && (headerExpanded || quickNavExpanded)) {
        headerExpanded = false;
        quickNavExpanded = false;
        scheduleIdleHide();
      }
    };

    resetHeaderOnRoute = (): void => {
      lastScrollY = Math.max(0, window.scrollY);
      scrollAnchorY = lastScrollY;
      lastScrollDir = 0;
      headerHidden = false;
      scheduleIdleHide();
    };

    // Start initial 10s inactivity countdown without tracking reactive state inside `$effect`.
    if (!prefersReducedMotion()) {
      idleTimer = window.setTimeout(onIdleTimeout, INACTIVITY_MS);
    }

    el.addEventListener('pointerenter', onPointerEnter);
    el.addEventListener('pointerleave', onPointerLeave);
    el.addEventListener('pointerdown', onPointerDown, true);
    el.addEventListener('click', onClickCapture, true);
    el.addEventListener('focusin', onFocusIn);
    el.addEventListener('focusout', onFocusOut);
    wake?.addEventListener('pointerenter', onWakePointerEnter);
    window.addEventListener('pointerdown', onWindowPointerDown, true);
    window.addEventListener('scroll', onWindowScroll, { passive: true });
    window.addEventListener('keydown', onWindowKeyDown);

    return () => {
      resetHeaderOnRoute = null;
      clearIdleTimer();
      el.removeEventListener('pointerenter', onPointerEnter);
      el.removeEventListener('pointerleave', onPointerLeave);
      el.removeEventListener('pointerdown', onPointerDown, true);
      el.removeEventListener('click', onClickCapture, true);
      el.removeEventListener('focusin', onFocusIn);
      el.removeEventListener('focusout', onFocusOut);
      wake?.removeEventListener('pointerenter', onWakePointerEnter);
      window.removeEventListener('pointerdown', onWindowPointerDown, true);
      window.removeEventListener('scroll', onWindowScroll);
      window.removeEventListener('keydown', onWindowKeyDown);
    };
  });

  function handleQuickNavSelect(item: OverflowPillItem, event: MouseEvent): void {
    const def = getQuickNavItem(item.id);
    if (def?.route === 'settings') {
      settingsSection = def.settingsSection ?? 'all';
    }
    quickNavExpanded = false;
    handleRouteClick(event);
  }

  function handleSkipToMain(event: MouseEvent): void {
    event.preventDefault();
    document.getElementById('main-content')?.focus();
  }

  function handleBoundaryError(error: unknown): void {
    trackError('app_boundary', error);
    console.error('Unhandled UI error:', error);
  }

  function reloadApp(): void {
    window.location.reload();
  }
</script>

<div class="flex min-h-dvh w-full overflow-x-clip">
  <a
    href="#main-content"
    onclick={handleSkipToMain}
    class="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-100 focus:rounded-lg focus:bg-accent focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-accent-ink focus:shadow-lg focus:outline-2 focus:outline-offset-2 focus:outline-ring"
  >
    Skip to main content
  </a>

  <div role="status" aria-live="polite" aria-atomic="true" class="sr-only">
    {routeAnnouncement}
  </div>

  <SideNav
    open={sidebarOpen}
    {activeRoute}
    activeSettingsSection={settingsSection}
    onOpen={() => {
      sidebarOpen = true;
    }}
    onClose={() => {
      sidebarOpen = false;
    }}
    onOpenCommandPalette={() => {
      shortcutsOpen = false;
      commandPaletteOpen = true;
    }}
    onSelectSettingsSection={(section) => {
      settingsSection = section;
    }}
  />

  <div class="flex min-h-dvh min-w-0 flex-1 flex-col">
    <header
      bind:this={headerEl}
      class="pointer-events-none sticky top-0 z-30 h-16 w-full overflow-x-clip sm:h-18"
    >
      <div class="absolute inset-x-0 top-0 flex flex-col items-center">
        <div
          bind:this={wakeEl}
          aria-hidden="true"
          class="absolute inset-x-0 top-0 flex h-7 items-start justify-center pt-2 {headerHidden
            ? 'pointer-events-auto'
            : 'pointer-events-none'}"
        >
          <span
            class="h-0.75 w-9 rounded-full bg-ink/35 motion-safe:transition-opacity {headerHidden
              ? 'opacity-100 motion-safe:delay-75 motion-safe:duration-200'
              : 'opacity-0 motion-safe:duration-100'}"
          ></span>
        </div>

        <div
          bind:this={proximityEl}
          class="header-proximity pointer-events-auto max-w-full px-2 pt-3 pb-2 sm:px-6 sm:pb-4"
          class:is-expanded={headerExpanded || quickNavExpanded}
          class:is-hidden={headerHidden}
        >
          <div
            bind:this={pillEl}
            class="header-pill flex max-w-full flex-nowrap items-center justify-between gap-1.5 border border-border bg-surface/95 shadow-sm sm:gap-2.5 {quickNavExpanded
              ? 'rounded-2xl p-2 sm:p-2.5'
              : 'rounded-full px-1.5 py-1 sm:px-2.5 sm:py-1.5'}"
          >
            {#if !quickNavExpanded}
              <div bind:this={leftControlsEl} class="flex shrink-0 items-center gap-0.5 sm:gap-1">
                <button
                  type="button"
                  data-direct-action
                  aria-expanded={sidebarOpen}
                  aria-label={sidebarOpen ? 'Close navigation menu' : 'Menu, open navigation'}
                  title={sidebarOpen ? 'Close menu' : 'Open menu'}
                  onclick={() => {
                    sidebarOpen = !sidebarOpen;
                  }}
                  class="flex shrink-0 items-center justify-center rounded-full px-2 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:bg-canvas hover:text-ink focus-visible:-outline-offset-2 sm:px-2.5 sm:py-1.5 sm:text-xs"
                >
                  {sidebarOpen ? 'Close' : 'Menu'}
                </button>

                <button
                  type="button"
                  data-direct-action
                  aria-label="Search, open command palette ({searchShortcut})"
                  title="Search ({searchShortcut})"
                  onclick={() => {
                    shortcutsOpen = false;
                    closeMobileSidebar();
                    commandPaletteOpen = true;
                  }}
                  class="flex shrink-0 items-center justify-center rounded-full px-2 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:bg-canvas hover:text-ink focus-visible:-outline-offset-2 sm:px-2.5 sm:py-1.5 sm:text-xs"
                >
                  Search
                </button>
              </div>

              <div class="h-4 w-px shrink-0 bg-border/80 sm:h-5" aria-hidden="true"></div>
            {/if}

            <OverflowPillBar
              items={quickNavItems}
              ariaLabel="Quick navigation"
              size="compact"
              budgetWidth={quickNavBudget}
              bind:expanded={quickNavExpanded}
              onSelect={handleQuickNavSelect}
            />

            {#if !quickNavExpanded && showTopTheme}
              <div class="h-4 w-px shrink-0 bg-border/80 sm:h-5" aria-hidden="true"></div>

              <div bind:this={themeControlsEl} class="flex shrink-0 items-center">
                <ThemeToggle />
              </div>
            {/if}
          </div>
        </div>

        <div
          class="pointer-events-auto motion-safe:transition-transform motion-safe:duration-200 {headerHidden
            ? '-translate-y-11 sm:-translate-y-14'
            : 'translate-y-0'}"
        >
          <PwaStatusBadge />
        </div>
      </div>
    </header>

    <main
      id="main-content"
      tabindex="-1"
      class="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center px-4 py-8 focus:outline-none sm:px-6 sm:py-10 {isTopAligned
        ? 'justify-start'
        : 'justify-center'}"
    >
      {#key pathname}
        <svelte:boundary onerror={handleBoundaryError}>
          {#if activeRoute === 'landing'}
            <Landing />
          {:else if activeRoute === 'workspace'}
            <Workspace />
          {:else if activeRoute === 'settings'}
            <Settings
              section={settingsSection}
              onSectionChange={(next) => {
                settingsSection = next;
                navigate(buildSettingsHref(next), { replace: true });
              }}
            />
          {:else if activeRoute === 'privacy'}
            <Privacy />
          {:else if activeRoute === 'terms'}
            <Terms />
          {:else if activeRoute === 'refunds'}
            <Refunds />
          {:else if activeRoute === 'licenses'}
            <Licenses />
          {:else if activeRoute === 'support'}
            <Support />
          {:else}
            <NotFound path={pathname} />
          {/if}

          {#snippet failed(error, reset)}
            <div
              role="alert"
              class="w-full max-w-md space-y-4 rounded-xl border border-border bg-surface p-6 text-center"
            >
              <h2 class="text-lg font-semibold text-ink">Something went wrong</h2>
              <p class="text-sm text-ink-muted">
                {error instanceof Error ? error.message : 'An unexpected error occurred.'}
              </p>
              <div class="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onclick={reset}
                  class="rounded-lg border border-border bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-2"
                >
                  Try Again
                </button>
                <button
                  type="button"
                  onclick={reloadApp}
                  class="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink transition-opacity hover:opacity-85"
                >
                  Reload
                </button>
              </div>
            </div>
          {/snippet}
        </svelte:boundary>
      {/key}
    </main>

    <footer class="mx-auto w-full max-w-4xl border-t border-border px-4 py-5 sm:px-6">
      <nav
        aria-label="Legal and support"
        class="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-ink-muted"
      >
        {#each FOOTER_NAV as link (link.href)}
          <a
            href={link.href}
            onclick={handleRouteClick}
            class="rounded-md px-1.5 py-0.5 transition-colors hover:text-ink"
          >
            {link.label}
          </a>
        {/each}
      </nav>
    </footer>
  </div>

  <CommandPalette
    open={commandPaletteOpen}
    onClose={() => {
      commandPaletteOpen = false;
    }}
    onOpenShortcuts={() => {
      shortcutsOpen = true;
    }}
    onSelectSettingsSection={(section) => {
      settingsSection = section;
    }}
  />

  <ShortcutsDialog
    open={shortcutsOpen}
    onClose={() => {
      shortcutsOpen = false;
    }}
  />

  <Toaster />
</div>
