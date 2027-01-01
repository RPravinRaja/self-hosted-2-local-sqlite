<!--
  Responsive single-line pill bar with automatic overflow detection.
  Keeps items on a single row; when items exceed available width, collapses
  overflow behind a `More (+N)` pill that wraps all items on click and swaps
  to `Collapse`. Works for both route links (`href`) and filter buttons.
-->
<script lang="ts">
  export interface OverflowPillItem {
    readonly id: string;
    readonly label: string;
    readonly href?: string;
    readonly active?: boolean;
  }

  interface Props {
    items: readonly OverflowPillItem[];
    ariaLabel: string;
    prefixLabel?: string;
    /** Optional max width budget (px) when rendered inside a shrink-to-fit pill. */
    budgetWidth?: number;
    size?: 'compact' | 'default';
    expanded?: boolean;
    onSelect?: (item: OverflowPillItem, event: MouseEvent) => void;
  }

  let {
    items,
    ariaLabel,
    prefixLabel,
    budgetWidth,
    size = 'default',
    expanded = $bindable(false),
    onSelect,
  }: Props = $props();

  let wrapEl = $state<HTMLDivElement | null>(null);
  let measureEl = $state<HTMLDivElement | null>(null);
  let visibleCount = $state(0);

  const clampedVisibleCount = $derived(
    visibleCount > 0 ? Math.min(visibleCount, items.length) : items.length,
  );
  const visibleItems = $derived(expanded ? items : items.slice(0, clampedVisibleCount));
  const hiddenCount = $derived(Math.max(0, items.length - clampedVisibleCount));
  const hasOverflow = $derived(hiddenCount > 0);

  const pillSizeClass = $derived(
    size === 'compact'
      ? 'px-2 py-1 text-[11px] sm:px-3 sm:py-1.5 sm:text-sm'
      : 'px-3 py-1 text-xs',
  );
  const gapClass = $derived(size === 'compact' ? 'gap-0.5 sm:gap-1' : 'gap-1');

  $effect(() => {
    const container = wrapEl;
    const measure = measureEl;
    const explicitBudget = budgetWidth;
    const totalItems = items.length;
    const itemsSignature = items.map((item) => `${item.id}:${item.label}`).join('|');
    if (!container || !measure || totalItems === 0 || itemsSignature.length === 0) return;

    let disposed = false;

    const recompute = (): void => {
      if (disposed) return;

      const availableWidth =
        explicitBudget !== undefined
          ? Math.floor(explicitBudget)
          : Math.floor(container.clientWidth) - 2;

      if (availableWidth <= 0) {
        visibleCount = totalItems;
        return;
      }

      const gap = Number.parseFloat(getComputedStyle(measure).columnGap) || 4;
      const prefixEl = measure.querySelector<HTMLElement>('[data-measure-prefix]');
      const moreEl = measure.querySelector<HTMLElement>('[data-measure-more]');
      const itemEls = Array.from(measure.querySelectorAll<HTMLElement>('[data-measure-item]'));

      const prefixWidth = prefixEl ? prefixEl.offsetWidth + 1 + gap : 0;
      const moreWidth = moreEl ? moreEl.offsetWidth + 1 : 0;

      let totalAllWidth = prefixWidth;
      for (const [index, itemEl] of itemEls.entries()) {
        totalAllWidth += itemEl.offsetWidth + 1 + (index > 0 ? gap : 0);
      }

      if (totalAllWidth <= availableWidth) {
        visibleCount = totalItems;
        expanded = false;
        return;
      }

      const budget = availableWidth - prefixWidth - moreWidth - gap;
      let used = 0;
      let fitCount = 0;

      for (const itemEl of itemEls) {
        const nextWidth = itemEl.offsetWidth + 1 + (fitCount > 0 ? gap : 0);
        if (used + nextWidth <= budget) {
          used += nextWidth;
          fitCount += 1;
        } else {
          break;
        }
      }

      visibleCount = Math.max(1, fitCount);
    };

    recompute();

    if ('fonts' in document) {
      void document.fonts.ready.then(recompute);
    }

    if (explicitBudget !== undefined || typeof ResizeObserver === 'undefined') {
      return () => {
        disposed = true;
      };
    }

    const resizeObserver = new ResizeObserver(recompute);
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      resizeObserver.disconnect();
    };
  });

  function handleItemClick(item: OverflowPillItem, event: MouseEvent): void {
    onSelect?.(item, event);
  }
</script>

<div bind:this={wrapEl} class="relative min-w-0 {budgetWidth === undefined ? 'w-full' : ''}">
  <!-- Off-flow measurement mirror (clipped so wide `w-max` never expands the viewport) -->
  <div
    aria-hidden="true"
    class="pointer-events-none invisible absolute inset-x-0 top-0 h-0 overflow-hidden"
  >
    <div bind:this={measureEl} class="flex w-max flex-nowrap items-center {gapClass}">
      {#if prefixLabel}
        <span data-measure-prefix class="shrink-0 whitespace-nowrap text-xs text-ink-muted">
          {prefixLabel}
        </span>
      {/if}
      {#each items as item (item.id)}
        <span
          data-measure-item
          class="shrink-0 whitespace-nowrap rounded-full font-medium {pillSizeClass}"
        >
          {item.label}
        </span>
      {/each}
      <span
        data-measure-more
        class="shrink-0 whitespace-nowrap rounded-full border border-transparent font-medium {pillSizeClass}"
      >
        More (+{items.length})
      </span>
    </div>
  </div>

  <!-- Visible pill bar: single line when collapsed, wrapped when expanded -->
  <nav
    aria-label={ariaLabel}
    class="flex items-center {gapClass} {expanded ? 'flex-wrap' : 'flex-nowrap'}"
  >
    {#if prefixLabel}
      <span class="shrink-0 whitespace-nowrap text-xs text-ink-muted">{prefixLabel}</span>
    {/if}

    {#each visibleItems as item (item.id)}
      {const pillClass = $derived(`shrink-0 whitespace-nowrap rounded-full font-medium transition-colors focus-visible:-outline-offset-2 ${pillSizeClass} ${
        item.active
          ? 'bg-accent-soft text-accent ring-1 ring-inset ring-accent/30'
          : 'text-ink-muted hover:bg-canvas hover:text-ink'
      }`)}

      {#if item.href}
        <a
          href={item.href}
          aria-current={item.active ? 'page' : undefined}
          onclick={(event) => handleItemClick(item, event)}
          class={pillClass}
        >
          {item.label}
        </a>
      {:else}
        <button
          type="button"
          aria-pressed={item.active ?? false}
          onclick={(event) => handleItemClick(item, event)}
          class={pillClass}
        >
          {item.label}
        </button>
      {/if}
    {/each}

    {#if hasOverflow || expanded}
      <button
        type="button"
        data-direct-action
        aria-expanded={expanded}
        onclick={() => {
          expanded = !expanded;
        }}
        class="shrink-0 whitespace-nowrap rounded-full border border-accent/35 bg-accent-soft/60 font-medium text-accent transition-colors hover:bg-accent-soft focus-visible:-outline-offset-2 {pillSizeClass}"
      >
        {expanded ? 'Collapse' : `More (+${hiddenCount})`}
      </button>
    {/if}
  </nav>
</div>
