<!--
  Live customizer for the top quick-navigation bar: pin/unpin routes and
  Settings shortcuts, reorder pinned items, and reset to defaults.
-->
<script lang="ts">
  import {
    DEFAULT_SHOW_TOP_THEME,
    getStoredQuickNavIds,
    getStoredShowTopTheme,
    isDefaultQuickNav,
    moveQuickNavItem,
    QUICK_NAV_CATALOG,
    QUICK_NAV_GROUPS,
    QUICK_NAV_STORAGE_KEY,
    QUICK_NAV_THEME_STORAGE_KEY,
    type QuickNavId,
    resetQuickNav,
    resolveQuickNavItems,
    subscribeQuickNav,
    subscribeTopTheme,
    toggleQuickNavItem,
    toggleShowTopTheme,
  } from '$shared/ui/quick-nav';
  import { showToast } from '$shared/ui/toast';

  const uid = $props.id();

  let pinnedIds = $state<QuickNavId[]>(getStoredQuickNavIds());
  let showTopTheme = $state<boolean>(getStoredShowTopTheme());

  const pinnedItems = $derived(resolveQuickNavItems(pinnedIds));
  const pinnedSet = $derived(new Set<QuickNavId>(pinnedIds));
  const isCustom = $derived(
    !isDefaultQuickNav(pinnedIds) || showTopTheme !== DEFAULT_SHOW_TOP_THEME,
  );

  $effect(() => {
    pinnedIds = getStoredQuickNavIds();
    showTopTheme = getStoredShowTopTheme();

    const unsubscribe = subscribeQuickNav((next) => {
      pinnedIds = next;
    });
    const unsubscribeTheme = subscribeTopTheme((next) => {
      showTopTheme = next;
    });

    const onStorage = (event: StorageEvent): void => {
      if (event.key === null || event.key === QUICK_NAV_STORAGE_KEY) {
        pinnedIds = getStoredQuickNavIds();
      }
      if (event.key === null || event.key === QUICK_NAV_THEME_STORAGE_KEY) {
        showTopTheme = getStoredShowTopTheme();
      }
    };

    window.addEventListener('storage', onStorage);
    return () => {
      unsubscribe();
      unsubscribeTheme();
      window.removeEventListener('storage', onStorage);
    };
  });

  function handleToggle(id: QuickNavId): void {
    pinnedIds = toggleQuickNavItem(id);
  }

  function handleToggleTheme(): void {
    showTopTheme = toggleShowTopTheme();
  }

  function handleMove(id: QuickNavId, direction: -1 | 1): void {
    pinnedIds = moveQuickNavItem(id, direction);
  }

  function handleReset(): void {
    pinnedIds = resetQuickNav();
    showTopTheme = getStoredShowTopTheme();
    showToast('Quick navigation reset to defaults', { tone: 'info' });
  }
</script>

<section
  aria-label="Top quick navigation customizer"
  class="w-full space-y-4 rounded-xl border border-border bg-surface p-4 text-left text-ink sm:p-5"
>
  <header class="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
    <div>
      <h2 class="text-base font-semibold">Top Quick Navigation</h2>
      <p class="text-xs text-ink-muted">
        Choose and reorder shortcuts shown in the top bar. Overflow items fold into More automatically.
      </p>
    </div>

    {#if isCustom}
      <button
        type="button"
        onclick={handleReset}
        class="rounded-md border border-border bg-canvas px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-surface-2"
      >
        Reset defaults
      </button>
    {/if}
  </header>

  <!-- Theme Switcher Visibility Toggle -->
  <div class="flex items-center justify-between gap-3 rounded-lg border border-border bg-canvas px-3 py-2.5">
    <div class="min-w-0">
      <p id="{uid}-top-theme-label" class="text-xs font-medium text-ink">
        Theme Switcher in Top Bar
      </p>
      <p class="text-[11px] text-ink-muted">
        Show the quick light/dark/system toggle inside the top navigation bar.
      </p>
    </div>

    <button
      type="button"
      role="switch"
      aria-checked={showTopTheme}
      aria-labelledby="{uid}-top-theme-label"
      onclick={handleToggleTheme}
      class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors {showTopTheme
        ? 'border-accent bg-accent'
        : 'border-border bg-surface-2'}"
    >
      <span
        aria-hidden="true"
        class="pointer-events-none inline-block h-3.5 w-3.5 rounded-full motion-safe:transition-transform {showTopTheme
          ? 'translate-x-4.5 bg-accent-ink'
          : 'translate-x-0.5 bg-ink-muted'}"
      ></span>
    </button>
  </div>

  <!-- Active Pinned Order -->
  <div class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <h3 class="text-xs font-semibold uppercase tracking-wide text-ink-muted">
        Pinned Order ({pinnedItems.length})
      </h3>
      <span class="text-[11px] text-ink-muted">Keep at least 1 item</span>
    </div>

    <div class="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-canvas p-2.5">
      {#each pinnedItems as item, index (item.id)}
        {const canMoveLeft = $derived(index > 0)}
        {const canMoveRight = $derived(index < pinnedItems.length - 1)}
        {const canRemove = $derived(pinnedItems.length > 1)}

        <div
          class="flex items-center gap-1 rounded-full border border-accent/35 bg-accent-soft/70 py-0.5 pr-1 pl-3 text-xs font-medium text-accent"
        >
          <span class="max-w-32 truncate">{item.label}</span>

          <div class="ml-0.5 flex items-center gap-0.5">
            <button
              type="button"
              disabled={!canMoveLeft}
              onclick={() => handleMove(item.id, -1)}
              aria-label="Move {item.label} left"
              title="Move left"
              class="inline-flex h-6 w-6 items-center justify-center rounded-full text-xs transition-colors hover:bg-surface disabled:opacity-35"
            >
              ←
            </button>

            <button
              type="button"
              disabled={!canMoveRight}
              onclick={() => handleMove(item.id, 1)}
              aria-label="Move {item.label} right"
              title="Move right"
              class="inline-flex h-6 w-6 items-center justify-center rounded-full text-xs transition-colors hover:bg-surface disabled:opacity-35"
            >
              →
            </button>

            <button
              type="button"
              disabled={!canRemove}
              onclick={() => handleToggle(item.id)}
              aria-label="Remove {item.label} from top bar"
              title={canRemove ? 'Remove from top bar' : 'At least one shortcut is required'}
              class="inline-flex h-6 w-6 items-center justify-center rounded-full text-xs transition-colors hover:bg-danger-soft hover:text-danger disabled:opacity-35"
            >
              ×
            </button>
          </div>
        </div>
      {/each}
    </div>
  </div>

  <!-- Available Shortcuts by Group -->
  <div class="space-y-3 border-t border-border pt-3">
    {#each QUICK_NAV_GROUPS as group (group.id)}
      {const groupItems = $derived(QUICK_NAV_CATALOG.filter((item) => item.group === group.id))}

      <div class="space-y-2">
        <h3 class="text-xs font-semibold uppercase tracking-wide text-ink-muted">
          {group.label}
        </h3>

        <div class="flex flex-wrap gap-1.5">
          {#each groupItems as item (item.id)}
            {const isPinned = $derived(pinnedSet.has(item.id))}
            {const isLockedLast = $derived(isPinned && pinnedItems.length === 1)}

            <button
              type="button"
              aria-pressed={isPinned}
              disabled={isLockedLast}
              onclick={() => handleToggle(item.id)}
              class="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60 {isPinned
                ? 'border-accent/40 bg-accent-soft text-accent'
                : 'border-border bg-canvas text-ink-muted hover:border-accent/50 hover:text-ink'}"
            >
              <span aria-hidden="true">{isPinned ? '✓' : '+'}</span>
              <span>{item.label}</span>
            </button>
          {/each}
        </div>
      </div>
    {/each}
  </div>
</section>
