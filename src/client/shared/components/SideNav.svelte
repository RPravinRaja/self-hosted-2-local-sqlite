<!--
  Responsive main side navigation:
  * Desktop (`lg:`): Always pinned (`sticky top-0 h-dvh self-start`)—defaults to a
    compact rail (`w-20`) and expands to a content-aware sidebar
    (`min-w-64` up to `min(22rem, 45vw)`). Scrolls independently only when the
    pointer/touch is inside the sidebar area, with zero scroll-chaining to the app.
  * Mobile (`< lg`): Full-height slide-over drawer (`max-w-full`) that locks
    background app scroll, traps keyboard focus while open, and restores focus on close.
-->
<script lang="ts">
  import { getCommandPaletteShortcut } from '$shared/ui/platform';
  import { promptPwaInstall, subscribePwaInstall } from '$shared/ui/pwa-install';
  import type { SettingsSectionId } from '$shared/ui/quick-nav';
  import { showToast } from '$shared/ui/toast';
  import { handleRouteClick, ROUTE_PATHS, type RouteId } from '../../router';

  export type { SettingsSectionId };

  interface Props {
    open: boolean;
    activeRoute: RouteId;
    activeSettingsSection: SettingsSectionId;
    onOpen: () => void;
    onClose: () => void;
    onOpenCommandPalette: () => void;
    onSelectSettingsSection: (section: SettingsSectionId) => void;
  }

  const {
    open,
    activeRoute,
    activeSettingsSection,
    onOpen,
    onClose,
    onOpenCommandPalette,
    onSelectSettingsSection,
  }: Props = $props();

  const DESKTOP_QUERY = '(min-width: 1024px)';
  const FOCUSABLE_SELECTOR =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const searchShortcut = getCommandPaletteShortcut();

  function readIsDesktop(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia(DESKTOP_QUERY).matches
    );
  }

  function settingsSectionHref(section: SettingsSectionId): string {
    return section === 'all' ? ROUTE_PATHS.settings : `${ROUTE_PATHS.settings}?section=${section}`;
  }

  const SETTINGS_SUBMENU: ReadonlyArray<{
    readonly id: SettingsSectionId;
    readonly label: string;
  }> = [
    { id: 'all', label: 'All Settings' },
    { id: 'appearance', label: 'Appearance & Preview' },
    { id: 'colors', label: 'Theme Colors' },
    { id: 'quick-nav', label: 'Top Quick Navigation' },
    { id: 'data', label: 'Local Data & Backup' },
    { id: 'privacy', label: 'Privacy Signals' },
  ];

  const MORE_SUBMENU: ReadonlyArray<{
    readonly id: RouteId;
    readonly label: string;
    readonly href: string;
  }> = [{ id: 'support', label: 'Help & Support', href: ROUTE_PATHS.support }];

  const LEGAL_MENU: ReadonlyArray<{
    readonly id: RouteId;
    readonly label: string;
    readonly href: string;
  }> = [
    { id: 'privacy', label: 'Privacy Policy', href: ROUTE_PATHS.privacy },
    { id: 'terms', label: 'Terms of Service', href: ROUTE_PATHS.terms },
    { id: 'refunds', label: 'Refund Policy', href: ROUTE_PATHS.refunds },
    { id: 'licenses', label: 'Open Source Licenses', href: ROUTE_PATHS.licenses },
  ];

  let isDesktopViewport = $state(readIsDesktop());
  let suppressTransition = $state(false);
  let settingsSubmenuOpen = $state(false);
  let moreSubmenuOpen = $state(false);
  let legalSectionOpen = $state(false);
  let canInstall = $state(false);

  let asideEl = $state<HTMLElement | null>(null);
  let closeBtnEl = $state<HTMLButtonElement | null>(null);
  let navScrollEl = $state<HTMLDivElement | null>(null);
  let railScrollEl = $state<HTMLElement | null>(null);

  const showCollapsedRail = $derived(!open && isDesktopViewport);
  const isAsideInert = $derived(!open && !isDesktopViewport);
  const isMoreRouteActive = $derived(MORE_SUBMENU.some((item) => item.id === activeRoute));
  const isLegalRouteActive = $derived(LEGAL_MENU.some((item) => item.id === activeRoute));

  $effect(() =>
    subscribePwaInstall((state) => {
      canInstall = state.canInstall;
    }),
  );

  function closeOnMobile(): void {
    if (!isDesktopViewport) {
      onClose();
    }
  }

  function handleLinkClick(event: MouseEvent): void {
    handleRouteClick(event);
    closeOnMobile();
  }

  function handleSettingsSubClick(section: SettingsSectionId, event: MouseEvent): void {
    onSelectSettingsSection(section);
    handleRouteClick(event);
    closeOnMobile();
  }

  function handleOpenSearch(): void {
    closeOnMobile();
    onOpenCommandPalette();
  }

  async function handleInstall(): Promise<void> {
    closeOnMobile();
    const outcome = await promptPwaInstall();
    if (outcome === 'accepted') {
      showToast('App installed', { tone: 'success' });
    }
  }

  function openWithSubmenu(target: 'more' | 'legal'): void {
    if (target === 'more') {
      moreSubmenuOpen = true;
    } else {
      legalSectionOpen = true;
    }
    onOpen();
  }

  function isolateWheelInScroller(scroller: HTMLElement | null, event: WheelEvent): void {
    if (!scroller) {
      event.preventDefault();
      return;
    }

    const hasOverflow = scroller.scrollHeight > scroller.clientHeight + 1;
    const isInsideScroller = event.target instanceof Node && scroller.contains(event.target);

    if (isInsideScroller) {
      const atTop = scroller.scrollTop <= 0 && event.deltaY < 0;
      const atBottom =
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1 &&
        event.deltaY > 0;
      if (!hasOverflow || atTop || atBottom) {
        event.preventDefault();
      }
      return;
    }

    event.preventDefault();
    if (hasOverflow) {
      scroller.scrollTop += event.deltaY;
    }
  }

  function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
    if (!container) return [];
    return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
      (el) => el.offsetParent !== null,
    );
  }

  // Track desktop breakpoint reactively so the rail stays interactive when collapsed on `lg:`.
  $effect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(DESKTOP_QUERY);
    isDesktopViewport = media.matches;

    let raf1 = 0;
    let raf2 = 0;

    const onChange = (event: MediaQueryListEvent): void => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      suppressTransition = true;
      isDesktopViewport = event.matches;

      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          suppressTransition = false;
        });
      });
    };

    media.addEventListener('change', onChange);
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      media.removeEventListener('change', onChange);
    };
  });

  // Keep active route's submenu expanded automatically.
  $effect(() => {
    if (activeRoute === 'settings') {
      settingsSubmenuOpen = true;
    } else if (isMoreRouteActive) {
      moreSubmenuOpen = true;
    } else if (isLegalRouteActive) {
      legalSectionOpen = true;
    }
  });

  // Mobile drawer open: lock background scroll, trap focus, close on Escape, and restore focus.
  $effect(() => {
    if (!open || isDesktopViewport || typeof document === 'undefined') return;

    const root = document.documentElement;
    const { body } = document;
    root.classList.add('overflow-hidden', 'overscroll-none');
    body.classList.add('overflow-hidden', 'overscroll-none');

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusRaf = window.requestAnimationFrame(() => {
      if (closeBtnEl) {
        closeBtnEl.focus();
      } else {
        getFocusableElements(asideEl)[0]?.focus();
      }
    });

    let lastTouchY: number | null = null;

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }

      if (event.key === 'Tab') {
        const focusableItems = getFocusableElements(asideEl);
        if (focusableItems.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusableItems[0];
        const last = focusableItems[focusableItems.length - 1];
        const active = document.activeElement;

        if (event.shiftKey && (active === first || !asideEl?.contains(active))) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && (active === last || !asideEl?.contains(active))) {
          event.preventDefault();
          first?.focus();
        }
      }
    };

    const onWindowWheel = (event: WheelEvent): void => {
      isolateWheelInScroller(navScrollEl, event);
    };

    const onWindowTouchStart = (event: TouchEvent): void => {
      const scroller = navScrollEl;
      const touch = event.touches[0];
      if (
        event.touches.length === 1 &&
        touch &&
        (!scroller || !(event.target instanceof Node) || !scroller.contains(event.target))
      ) {
        lastTouchY = touch.clientY;
      } else {
        lastTouchY = null;
      }
    };

    const onWindowTouchMove = (event: TouchEvent): void => {
      const scroller = navScrollEl;
      const hasOverflow = scroller !== null && scroller.scrollHeight > scroller.clientHeight + 1;
      const isInsideScroller =
        scroller !== null && event.target instanceof Node && scroller.contains(event.target);

      if (isInsideScroller) {
        if (!hasOverflow) {
          event.preventDefault();
        }
        return;
      }

      event.preventDefault();
      const touch = event.touches[0];
      if (lastTouchY !== null && touch && scroller && hasOverflow) {
        scroller.scrollTop += lastTouchY - touch.clientY;
        lastTouchY = touch.clientY;
      }
    };

    const resetTouch = (): void => {
      lastTouchY = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('wheel', onWindowWheel, { passive: false });
    window.addEventListener('touchstart', onWindowTouchStart, { passive: true });
    window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
    window.addEventListener('touchend', resetTouch, { passive: true });
    window.addEventListener('touchcancel', resetTouch, { passive: true });

    return () => {
      window.cancelAnimationFrame(focusRaf);
      root.classList.remove('overflow-hidden', 'overscroll-none');
      body.classList.remove('overflow-hidden', 'overscroll-none');
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('wheel', onWindowWheel);
      window.removeEventListener('touchstart', onWindowTouchStart);
      window.removeEventListener('touchmove', onWindowTouchMove);
      window.removeEventListener('touchend', resetTouch);
      window.removeEventListener('touchcancel', resetTouch);
      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus();
      }
    };
  });

  // Desktop: isolate sidebar wheel scrolling strictly inside the sidebar area so it never bumps main app scroll.
  $effect(() => {
    const aside = asideEl;
    if (!isDesktopViewport || !aside) return;

    const onAsideWheel = (event: WheelEvent): void => {
      const scroller = showCollapsedRail ? railScrollEl : navScrollEl;
      isolateWheelInScroller(scroller, event);
    };

    aside.addEventListener('wheel', onAsideWheel, { passive: false });
    return () => aside.removeEventListener('wheel', onAsideWheel);
  });
</script>

<!-- Mobile scrim backdrop (flat color, zero GPU backdrop-blur) -->
{#if open}
  <button
    type="button"
    tabindex={-1}
    aria-label="Close navigation menu"
    onclick={onClose}
    class="fixed inset-0 z-40 touch-none overscroll-none bg-scrim lg:hidden"
  ></button>
{/if}

<aside
  bind:this={asideEl}
  aria-label="Main navigation"
  inert={isAsideInert}
  class="fixed inset-y-0 left-0 z-50 flex flex-col overflow-hidden overscroll-contain border-border bg-surface text-ink lg:sticky lg:top-0 lg:z-20 lg:h-dvh lg:shrink-0 lg:self-start [&_a]:focus-visible:outline-2 [&_a]:focus-visible:-outline-offset-2 [&_a]:focus-visible:outline-ring [&_button]:focus-visible:outline-2 [&_button]:focus-visible:-outline-offset-2 [&_button]:focus-visible:outline-ring {suppressTransition
    ? 'transition-none'
    : 'motion-safe:transition-transform motion-safe:duration-200'} {open
    ? 'w-fit min-w-[min(16rem,100%)] max-w-full translate-x-0 border-r shadow-xl lg:min-w-64 lg:max-w-[min(22rem,45vw)] lg:shadow-none'
    : 'max-lg:pointer-events-none max-lg:w-fit max-lg:min-w-[min(16rem,100%)] max-lg:max-w-full -translate-x-full max-lg:border-r-0 lg:w-20 lg:translate-x-0 lg:border-r'}"
>
  {#if showCollapsedRail}
    <!-- Desktop Collapsed Slim Rail (pinned, independent scroll on short screens) -->
    <div class="flex h-full w-20 flex-col items-center py-3.5">
      <a
        href={ROUTE_PATHS.landing}
        onclick={handleLinkClick}
        title="App Starter"
        class="flex h-9 w-9 shrink-0 touch-none items-center justify-center rounded-xl border border-border bg-canvas text-xs font-bold text-ink transition-opacity hover:opacity-90"
      >
        <span class="sr-only">App Starter Home</span>
        <span aria-hidden="true">AS</span>
      </a>

      <nav
        bind:this={railScrollEl}
        aria-label="Quick sidebar navigation"
        class="mt-2.5 flex min-h-0 w-full flex-1 touch-pan-y flex-col items-center gap-1.5 overflow-y-auto overscroll-y-contain px-1.5 py-1.5 scrollbar-none [&::-webkit-scrollbar]:hidden"
      >
        <button
          type="button"
          onclick={onOpen}
          aria-label="Expand sidebar"
          title="Expand sidebar"
          class="flex h-9 w-full shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-medium text-ink-muted transition-colors hover:bg-canvas hover:text-ink"
        >
          <span aria-hidden="true">Expand</span>
        </button>

        <button
          type="button"
          onclick={handleOpenSearch}
          aria-label="Search commands ({searchShortcut})"
          title="Search ({searchShortcut})"
          class="flex h-9 w-full shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-medium text-ink-muted transition-colors hover:bg-canvas hover:text-ink"
        >
          <span aria-hidden="true">Search</span>
        </button>

        <a
          href={ROUTE_PATHS.landing}
          onclick={handleLinkClick}
          aria-current={activeRoute === 'landing' ? 'page' : undefined}
          title="Home"
          class="flex h-9 w-full shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-medium transition-colors {activeRoute ===
          'landing'
            ? 'bg-accent-soft text-accent'
            : 'text-ink-muted hover:bg-canvas hover:text-ink'}"
        >
          Home
        </a>

        <a
          href={ROUTE_PATHS.workspace}
          onclick={handleLinkClick}
          aria-current={activeRoute === 'workspace' ? 'page' : undefined}
          title="Workspace"
          class="flex h-9 w-full shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-medium transition-colors {activeRoute ===
          'workspace'
            ? 'bg-accent-soft text-accent'
            : 'text-ink-muted hover:bg-canvas hover:text-ink'}"
        >
          Workspace
        </a>

        <button
          type="button"
          onclick={() => openWithSubmenu('more')}
          aria-label="Open More menu"
          title="More"
          class="flex h-9 w-full shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-medium transition-colors {isMoreRouteActive
            ? 'bg-accent-soft text-accent'
            : 'text-ink-muted hover:bg-canvas hover:text-ink'}"
        >
          <span aria-hidden="true">More</span>
        </button>

        <button
          type="button"
          onclick={() => openWithSubmenu('legal')}
          aria-label="Open Resources and Legal menu"
          title="Resources & Legal"
          class="flex h-9 w-full shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-medium transition-colors {isLegalRouteActive
            ? 'bg-accent-soft text-accent'
            : 'text-ink-muted hover:bg-canvas hover:text-ink'}"
        >
          <span aria-hidden="true">Legal</span>
        </button>
      </nav>

      <div class="mt-auto flex w-full shrink-0 touch-none flex-col items-center gap-2 px-1.5 pt-3">
        {#if canInstall}
          <button
            type="button"
            onclick={() => {
              void handleInstall();
            }}
            aria-label="Install app"
            title="Install app"
            class="flex h-9 w-full items-center justify-center rounded-full bg-accent-soft px-1 text-[10px] font-medium text-accent transition-opacity hover:opacity-85"
          >
            <span aria-hidden="true">Install</span>
          </button>
        {/if}

        <a
          href={ROUTE_PATHS.settings}
          onclick={(event) => handleSettingsSubClick('all', event)}
          aria-current={activeRoute === 'settings' ? 'page' : undefined}
          title="Settings"
          class="flex h-9 w-full items-center justify-center rounded-full px-1 text-[10px] font-medium transition-colors {activeRoute ===
          'settings'
            ? 'bg-accent-soft text-accent'
            : 'text-ink-muted hover:bg-canvas hover:text-ink'}"
        >
          <span class="sr-only">Open </span>Settings
        </a>

        <button
          type="button"
          onclick={onOpen}
          aria-label="Local Workspace (expand sidebar)"
          title="Local Workspace · On-device storage"
          class="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-canvas text-[11px] font-semibold text-ink-muted transition-colors hover:border-accent/50 hover:text-ink"
        >
          LW
        </button>
      </div>
    </div>
  {:else}
    <!-- Expanded Dynamic-Width Sidebar (independent vertical scroll, `...` text truncation) -->
    <div class="flex h-full w-full min-w-0 flex-col">
      <!-- Top Brand & Collapse Toggle Row -->
      <div
        class="flex min-w-0 shrink-0 touch-none items-center justify-between gap-2 border-b border-border px-4 py-3.5"
      >
        <a
          href={ROUTE_PATHS.landing}
          onclick={handleLinkClick}
          title="App Starter"
          class="-m-1 flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 text-sm font-semibold tracking-tight text-ink"
        >
          <span
            aria-hidden="true"
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-canvas text-[11px] font-bold text-ink"
          >
            AS
          </span>
          <span class="truncate">App Starter</span>
        </a>

        <button
          bind:this={closeBtnEl}
          type="button"
          onclick={onClose}
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
          class="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-canvas hover:text-ink"
        >
          Collapse
        </button>
      </div>

      <!-- Independent Scrollable Navigation Area -->
      <div
        bind:this={navScrollEl}
        class="min-h-0 min-w-0 flex-1 touch-pan-y overflow-y-auto overscroll-y-contain px-2.5 py-3"
      >
        <button
          type="button"
          onclick={handleOpenSearch}
          class="mb-2.5 flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-canvas px-3 py-2 text-xs font-medium text-ink-muted transition-colors hover:border-accent/50 hover:text-ink"
        >
          <span class="truncate">Quick Search...</span>
          <kbd
            class="hidden shrink-0 rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted sm:inline"
          >
            {searchShortcut}
          </kbd>
        </button>

        <nav aria-label="Sidebar primary" class="space-y-1">
          <a
            href={ROUTE_PATHS.landing}
            onclick={handleLinkClick}
            aria-current={activeRoute === 'landing' ? 'page' : undefined}
            title="Home"
            class="flex min-w-0 items-center rounded-full px-3 py-2 text-sm font-medium transition-colors {activeRoute ===
            'landing'
              ? 'bg-accent-soft text-accent'
              : 'text-ink-muted hover:bg-canvas hover:text-ink'}"
          >
            <span class="truncate">Home</span>
          </a>

          <a
            href={ROUTE_PATHS.workspace}
            onclick={handleLinkClick}
            aria-current={activeRoute === 'workspace' ? 'page' : undefined}
            title="Workspace"
            class="flex min-w-0 items-center rounded-full px-3 py-2 text-sm font-medium transition-colors {activeRoute ===
            'workspace'
              ? 'bg-accent-soft text-accent'
              : 'text-ink-muted hover:bg-canvas hover:text-ink'}"
          >
            <span class="truncate">Workspace</span>
          </a>

          <!-- Settings Inline Dropdown -->
          <div class="min-w-0">
            <div
              class="flex min-w-0 items-center justify-between rounded-full transition-colors {activeRoute ===
              'settings'
                ? 'bg-accent-soft text-accent'
                : 'text-ink-muted hover:bg-canvas hover:text-ink'}"
            >
              <a
                href={ROUTE_PATHS.settings}
                onclick={(event) => handleSettingsSubClick('all', event)}
                aria-current={activeRoute === 'settings' ? 'page' : undefined}
                title="Settings"
                class="flex min-w-0 flex-1 items-center rounded-full px-3 py-2 text-sm font-medium"
              >
                <span class="truncate">Settings</span>
              </a>

              <button
                type="button"
                aria-expanded={settingsSubmenuOpen}
                aria-label="Toggle Settings submenu"
                onclick={() => {
                  settingsSubmenuOpen = !settingsSubmenuOpen;
                }}
                class="mr-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-surface-2"
              >
                <span
                  aria-hidden="true"
                  class="inline-block h-1.5 w-1.5 border-r-[1.5px] border-b-[1.5px] border-current motion-safe:transition-transform {settingsSubmenuOpen
                    ? 'translate-y-0.5 -rotate-135'
                    : '-translate-y-0.5 rotate-45'}"
                ></span>
              </button>
            </div>

            {#if settingsSubmenuOpen}
              <ul class="mt-1 ml-4 space-y-0.5 border-l border-border pl-2.5">
                {#each SETTINGS_SUBMENU as sub (sub.id)}
                  {const isSubActive = $derived(
                    activeRoute === 'settings' && activeSettingsSection === sub.id,
                  )}
                  <li class="min-w-0">
                    <a
                      href={settingsSectionHref(sub.id)}
                      onclick={(event) => handleSettingsSubClick(sub.id, event)}
                      aria-current={isSubActive ? 'location' : undefined}
                      title={sub.label}
                      class="block truncate rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors {isSubActive
                        ? 'bg-accent-soft/80 text-accent'
                        : 'text-ink-muted hover:bg-canvas hover:text-ink'}"
                    >
                      {sub.label}
                    </a>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>

          <!-- More Inline Dropdown -->
          <div class="min-w-0">
            <button
              type="button"
              aria-expanded={moreSubmenuOpen}
              title="More"
              onclick={() => {
                moreSubmenuOpen = !moreSubmenuOpen;
              }}
              class="flex w-full min-w-0 items-center justify-between gap-3 rounded-full px-3 py-2 text-sm font-medium transition-colors {isMoreRouteActive
                ? 'bg-accent-soft text-accent'
                : moreSubmenuOpen
                  ? 'bg-surface-2 text-ink'
                  : 'text-ink-muted hover:bg-canvas hover:text-ink'}"
            >
              <span class="truncate">More</span>

              <span
                aria-hidden="true"
                class="mr-2 inline-block h-1.5 w-1.5 shrink-0 border-r-[1.5px] border-b-[1.5px] border-current motion-safe:transition-transform {moreSubmenuOpen
                  ? 'translate-y-0.5 -rotate-135'
                  : '-translate-y-0.5 rotate-45'}"
              ></span>
            </button>

            {#if moreSubmenuOpen}
              <ul class="mt-1 ml-4 space-y-0.5 border-l border-border pl-2.5">
                {#each MORE_SUBMENU as item (item.id)}
                  {const isCurrent = $derived(activeRoute === item.id)}
                  <li class="min-w-0">
                    <a
                      href={item.href}
                      onclick={handleLinkClick}
                      aria-current={isCurrent ? 'page' : undefined}
                      title={item.label}
                      class="block truncate rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors {isCurrent
                        ? 'bg-accent-soft/80 text-accent'
                        : 'text-ink-muted hover:bg-canvas hover:text-ink'}"
                    >
                      {item.label}
                    </a>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        </nav>

        <!-- Resources & Legal Inline Dropdown -->
        <div class="mt-3 min-w-0 border-t border-border pt-3">
          <button
            type="button"
            aria-expanded={legalSectionOpen}
            title="Resources & Legal"
            onclick={() => {
              legalSectionOpen = !legalSectionOpen;
            }}
            class="flex w-full min-w-0 items-center justify-between gap-3 rounded-full px-3 py-2 text-xs font-semibold uppercase tracking-wide transition-colors {isLegalRouteActive
              ? 'text-accent'
              : 'text-ink-muted hover:bg-canvas hover:text-ink'}"
          >
            <span class="truncate">Resources &amp; Legal</span>

            <span
              aria-hidden="true"
              class="mr-2 inline-block h-1.5 w-1.5 shrink-0 border-r-[1.5px] border-b-[1.5px] border-current motion-safe:transition-transform {legalSectionOpen
                ? 'translate-y-0.5 -rotate-135'
                : '-translate-y-0.5 rotate-45'}"
            ></span>
          </button>

          {#if legalSectionOpen}
            <nav aria-label="Resources and legal">
              <ul class="mt-1 ml-4 space-y-0.5 border-l border-border pl-2.5">
                {#each LEGAL_MENU as item (item.id)}
                  {const isCurrent = $derived(activeRoute === item.id)}
                  <li class="min-w-0">
                    <a
                      href={item.href}
                      onclick={handleLinkClick}
                      aria-current={isCurrent ? 'page' : undefined}
                      title={item.label}
                      class="block truncate rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors {isCurrent
                        ? 'bg-accent-soft/80 text-accent'
                        : 'text-ink-muted hover:bg-canvas hover:text-ink'}"
                    >
                      {item.label}
                    </a>
                  </li>
                {/each}
              </ul>
            </nav>
          {/if}
        </div>
      </div>

      <!-- Sticky Bottom Footer (Install CTA when available + Local Status + Settings Link) -->
      <div class="mt-auto shrink-0 touch-none space-y-2 border-t border-border px-3.5 py-3">
        {#if canInstall}
          <button
            type="button"
            onclick={() => {
              void handleInstall();
            }}
            class="flex w-full items-center justify-center rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink transition-opacity hover:opacity-90"
          >
            Install App
          </button>
        {/if}

        <div class="flex min-w-0 items-center justify-between gap-2">
          <div class="min-w-0 flex-1">
            <p class="truncate text-xs font-semibold text-ink">Local Workspace</p>
            <p class="truncate text-[11px] text-ink-muted">On-device storage</p>
          </div>

          <a
            href={ROUTE_PATHS.settings}
            onclick={(event) => handleSettingsSubClick('all', event)}
            title="Settings"
            class="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors {activeRoute ===
            'settings'
              ? 'bg-accent-soft text-accent'
              : 'text-ink-muted hover:bg-canvas hover:text-ink'}"
          >
            <span class="sr-only">Open </span>Settings
          </a>
        </div>
      </div>
    </div>
  {/if}
</aside>
