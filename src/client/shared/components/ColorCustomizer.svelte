<!--
  Live editor for the 11 user-editable CSS design tokens in the active mode
  (`light` or `dark`), with 2-tier grouping (Core 3 + collapsible Advanced),
  single-line expandable starter presets (Amber default), real-time WCAG 2.1 +
  APCA contrast checks & auto-fix, and per-token/mode resets. Syncs with `<html>`
  class changes (`MutationObserver`) and `subscribeColors()`.
-->
<script lang="ts">
  import { copyToClipboard } from '$shared/ui/clipboard';
  import {
    COLOR_TOKEN_GROUPS,
    COLOR_TOKENS,
    type ColorTokenKey,
    getApcaContrast,
    getContrastRatio,
    getDefaultColor,
    getStoredColorOverrides,
    isValidHex,
    pickContrastInk,
    previewColorToken,
    type ResolvedColorMode,
    resetAllColors,
    resetColorToken,
    resetModeColors,
    type StoredColorOverrides,
    setColorToken,
    setColorTokens,
    subscribeColors,
  } from '$shared/ui/color-tokens';
  import { syncThemeColor } from '$shared/ui/theme-init';
  import { showToast } from '$shared/ui/toast';

  interface Props {
    /** Optional allowlist to expose only a subset of tokens. */
    tokens?: readonly ColorTokenKey[];
    /** Show the bottom live badge strip (hidden when paired with the Bento Live Preview card). */
    showPreview?: boolean;
  }

  const { tokens, showPreview = true }: Props = $props();
  const uid = $props.id();

  const CORE_TOKEN_KEYS: ReadonlySet<ColorTokenKey> = new Set(['accent', 'canvas', 'surface']);

  const STARTER_PALETTES: ReadonlyArray<{
    readonly id: string;
    readonly label: string;
    readonly light: Partial<Record<ColorTokenKey, string>>;
    readonly dark: Partial<Record<ColorTokenKey, string>>;
  }> = [
    {
      id: 'amber',
      label: 'Amber',
      light: { accent: '#9f4100', 'accent-ink': '#fafafa', canvas: '#fafafa', surface: '#f2f2f2' },
      dark: { accent: '#fa7814', 'accent-ink': '#101010', canvas: '#101010', surface: '#181818' },
    },
    {
      id: 'oled',
      label: 'OLED',
      light: { canvas: '#ffffff', surface: '#f4f4f5' },
      dark: { canvas: '#000000', surface: '#0e0e0e' },
    },
    {
      id: 'ocean',
      label: 'Ocean',
      light: { accent: '#0369a1', canvas: '#f5f9fc', surface: '#eaf2f8' },
      dark: { accent: '#38bdf8', canvas: '#0b1120', surface: '#131c31' },
    },
    {
      id: 'emerald',
      label: 'Emerald',
      light: { accent: '#047857', canvas: '#f5fbf8', surface: '#e9f5ef' },
      dark: { accent: '#10b981', canvas: '#0a1411', surface: '#11201b' },
    },
    {
      id: 'violet',
      label: 'Violet',
      light: { accent: '#6d28d9', canvas: '#f9f6ff', surface: '#f0ebfa' },
      dark: { accent: '#a78bfa', 'accent-ink': '#101010', canvas: '#100d1a', surface: '#191428' },
    },
    {
      id: 'rose',
      label: 'Rose',
      light: { accent: '#be123c', canvas: '#fff6f8', surface: '#fae9ee' },
      dark: { accent: '#fb7185', 'accent-ink': '#101010', canvas: '#170d11', surface: '#23141a' },
    },
    {
      id: 'cobalt',
      label: 'Cobalt',
      light: { accent: '#1d4ed8', canvas: '#f5f8ff', surface: '#eaeffc' },
      dark: { accent: '#60a5fa', canvas: '#0c1220', surface: '#141d32' },
    },
    {
      id: 'teal',
      label: 'Teal',
      light: { accent: '#0f766e', canvas: '#f4fbfb', surface: '#e7f4f4' },
      dark: { accent: '#2dd4bf', canvas: '#091516', surface: '#102123' },
    },
    {
      id: 'gold',
      label: 'Gold',
      light: { accent: '#b45309', canvas: '#fdfbf5', surface: '#f6f0e2' },
      dark: { accent: '#f59e0b', canvas: '#14110b', surface: '#201b11' },
    },
    {
      id: 'crimson',
      label: 'Crimson',
      light: { accent: '#b91c1c', canvas: '#fff6f6', surface: '#faeaea' },
      dark: { accent: '#f87171', 'accent-ink': '#101010', canvas: '#160d0d', surface: '#221414' },
    },
    {
      id: 'forest',
      label: 'Forest',
      light: { accent: '#15803d', canvas: '#f5fbf6', surface: '#e9f5ec' },
      dark: { accent: '#4ade80', canvas: '#0b140d', surface: '#132116' },
    },
    {
      id: 'slate',
      label: 'Slate',
      light: { accent: '#334155', canvas: '#f8fafc', surface: '#eef2f6' },
      dark: { accent: '#94a3b8', canvas: '#0f172a', surface: '#1e293b' },
    },
  ];

  function readActiveMode(): ResolvedColorMode {
    if (typeof document === 'undefined') return 'light';
    return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  }

  let activeMode = $state<ResolvedColorMode>(readActiveMode());
  let overrides = $state<StoredColorOverrides>(getStoredColorOverrides());
  let showAdvanced = $state(false);

  let presetsWrapEl = $state<HTMLDivElement | null>(null);
  let presetsMeasureEl = $state<HTMLDivElement | null>(null);
  let presetsExpanded = $state(false);
  let visiblePresetCount = $state<number>(STARTER_PALETTES.length);

  const activeOverrides = $derived(overrides[activeMode]);
  const modeOverrideCount = $derived(Object.keys(activeOverrides).length);
  const totalOverrideCount = $derived(
    Object.keys(overrides.light).length + Object.keys(overrides.dark).length,
  );

  const visibleTokens = $derived(
    tokens ? COLOR_TOKENS.filter((token) => tokens.includes(token.key)) : COLOR_TOKENS,
  );

  // When no custom allowlist is passed, split into Core (always visible) + Advanced (collapsible).
  const useTwoTier = $derived(!tokens);
  const coreTokens = $derived(
    useTwoTier ? visibleTokens.filter((token) => CORE_TOKEN_KEYS.has(token.key)) : [],
  );
  const advancedTokens = $derived(
    useTwoTier ? visibleTokens.filter((token) => !CORE_TOKEN_KEYS.has(token.key)) : visibleTokens,
  );
  const advancedOverrideCount = $derived(
    advancedTokens.filter((token) => Object.hasOwn(activeOverrides, token.key)).length,
  );

  const visiblePalettes = $derived(
    presetsExpanded ? STARTER_PALETTES : STARTER_PALETTES.slice(0, visiblePresetCount),
  );
  const hiddenPresetCount = $derived(Math.max(0, STARTER_PALETTES.length - visiblePresetCount));
  const hasPresetOverflow = $derived(hiddenPresetCount > 0);

  const effective = $derived(
    Object.fromEntries(
      COLOR_TOKENS.map((token) => [token.key, activeOverrides[token.key] ?? token[activeMode]]),
    ) as Record<ColorTokenKey, string>,
  );

  function resolvePresetAccentInk(
    mode: ResolvedColorMode,
    paletteValues: Partial<Record<ColorTokenKey, string>>,
  ): string {
    if (paletteValues['accent-ink']) return paletteValues['accent-ink'];
    if (paletteValues.accent) return pickContrastInk(paletteValues.accent);
    return getDefaultColor(mode, 'accent-ink');
  }

  const activePaletteId = $derived.by(() => {
    for (const palette of STARTER_PALETTES) {
      const target = palette[activeMode];
      const checksAccentInk = Boolean(target.accent || target['accent-ink']);
      const expectedAccentInk = checksAccentInk
        ? resolvePresetAccentInk(activeMode, target)
        : null;
      const matches =
        (!checksAccentInk ||
          effective['accent-ink'].toLowerCase() === expectedAccentInk?.toLowerCase()) &&
        Object.entries(target).every(
          ([key, hex]) => effective[key as ColorTokenKey].toLowerCase() === hex?.toLowerCase(),
        );
      if (matches) return palette.id;
    }
    return null;
  });

  const canvasInkRatio = $derived(getContrastRatio(effective.canvas, effective.ink));
  const surfaceInkRatio = $derived(getContrastRatio(effective.surface, effective.ink));
  const canvasMutedRatio = $derived(getContrastRatio(effective.canvas, effective['ink-muted']));
  const surfaceMutedRatio = $derived(getContrastRatio(effective.surface, effective['ink-muted']));
  const accentInkRatio = $derived(getContrastRatio(effective.accent, effective['accent-ink']));
  const accentInkApca = $derived(getApcaContrast(effective['accent-ink'], effective.accent));
  const accentContrastLow = $derived(accentInkRatio < 4.5 && accentInkApca < 45);

  const contrastWarnings = $derived(
    [
      canvasInkRatio < 4.5 ? `Canvas/Text ${canvasInkRatio.toFixed(1)}:1` : null,
      surfaceInkRatio < 4.5 ? `Surface/Text ${surfaceInkRatio.toFixed(1)}:1` : null,
      canvasMutedRatio < 4.5 ? `Canvas/Muted ${canvasMutedRatio.toFixed(1)}:1` : null,
      surfaceMutedRatio < 4.5 ? `Surface/Muted ${surfaceMutedRatio.toFixed(1)}:1` : null,
      accentContrastLow ? `Accent/Text Lc ${Math.round(accentInkApca)}` : null,
    ].filter((item): item is string => item !== null),
  );

  $effect(() => {
    const root = document.documentElement;
    activeMode = readActiveMode();
    overrides = getStoredColorOverrides();

    const observer = new MutationObserver(() => {
      const next = readActiveMode();
      if (next !== activeMode) {
        activeMode = next;
      }
    });

    observer.observe(root, { attributes: true, attributeFilter: ['class'] });

    // Receives updates from local edits, backup import/reset, and cross-tab sync via `initTheme()`.
    const unsubscribeColors = subscribeColors((next) => {
      overrides = next;
    });

    return () => {
      observer.disconnect();
      unsubscribeColors();
    };
  });

  // Measures exact preset pill widths so collapsed presets stay on one single line with a `More` button.
  $effect(() => {
    if (!useTwoTier) return;
    const container = presetsWrapEl;
    const measure = presetsMeasureEl;
    if (!container || !measure) return;

    let disposed = false;

    const recompute = (): void => {
      if (disposed) return;

      const containerWidth = Math.floor(container.clientWidth) - 2;
      if (containerWidth <= 0) {
        visiblePresetCount = STARTER_PALETTES.length;
        return;
      }

      const gap = Number.parseFloat(getComputedStyle(measure).columnGap) || 6;
      const labelEl = measure.querySelector<HTMLElement>('[data-measure-label]');
      const moreEl = measure.querySelector<HTMLElement>('[data-measure-more]');
      const presetEls = Array.from(measure.querySelectorAll<HTMLElement>('[data-measure-preset]'));

      const labelWidth = labelEl ? labelEl.offsetWidth + gap : 0;
      const moreWidth = moreEl ? moreEl.offsetWidth : 0;

      let totalAllWidth = labelWidth;
      for (const [index, presetEl] of presetEls.entries()) {
        totalAllWidth += presetEl.offsetWidth + (index > 0 ? gap : 0);
      }

      if (totalAllWidth <= containerWidth) {
        visiblePresetCount = STARTER_PALETTES.length;
        presetsExpanded = false;
        return;
      }

      const budget = containerWidth - labelWidth - moreWidth - gap;
      let used = 0;
      let fitCount = 0;

      for (const presetEl of presetEls) {
        const nextWidth = presetEl.offsetWidth + (fitCount > 0 ? gap : 0);
        if (used + nextWidth <= budget) {
          used += nextWidth;
          fitCount += 1;
        } else {
          break;
        }
      }

      visiblePresetCount = Math.max(1, fitCount);
    };

    recompute();

    if ('fonts' in document) {
      void document.fonts.ready.then(recompute);
    }

    if (typeof ResizeObserver === 'undefined') {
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

  const PERSIST_DEBOUNCE_MS = 120;
  let pendingPersist: { mode: ResolvedColorMode; key: ColorTokenKey; hex: string } | null = null;
  let persistTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

  function flushPendingPersist(): void {
    if (persistTimer !== null) {
      globalThis.clearTimeout(persistTimer);
      persistTimer = null;
    }
    if (!pendingPersist) return;
    const { mode, key, hex } = pendingPersist;
    pendingPersist = null;
    overrides = setColorToken(mode, key, hex, true);
    if (key === 'canvas') {
      syncThemeColor();
    }
  }

  $effect(() => () => flushPendingPersist());

  function applyHexValue(key: ColorTokenKey, hex: string): void {
    flushPendingPersist();
    overrides = setColorToken(activeMode, key, hex, true);
    if (key === 'canvas') {
      syncThemeColor();
    }
  }

  function handleColorInput(
    key: ColorTokenKey,
    event: Event & { currentTarget: HTMLInputElement },
  ): void {
    const hex = event.currentTarget.value.trim().toLowerCase();
    if (!isValidHex(hex)) return;

    // Update CSSOM and local UI immediately; debounce localStorage serialization.
    previewColorToken(key, hex);
    const nextModeOverrides = { ...overrides[activeMode], [key]: hex };
    if (key === 'accent') {
      nextModeOverrides['accent-ink'] = pickContrastInk(hex);
    }
    overrides = { ...overrides, [activeMode]: nextModeOverrides };

    pendingPersist = { mode: activeMode, key, hex };
    if (persistTimer !== null) {
      globalThis.clearTimeout(persistTimer);
    }
    persistTimer = globalThis.setTimeout(flushPendingPersist, PERSIST_DEBOUNCE_MS);
  }

  function handleHexInput(
    key: ColorTokenKey,
    event: Event & { currentTarget: HTMLInputElement },
  ): void {
    const raw = event.currentTarget.value.trim();
    const formatted = raw.startsWith('#') ? raw : `#${raw}`;
    if (isValidHex(formatted)) {
      applyHexValue(key, formatted);
    }
  }

  function handleHexChange(
    key: ColorTokenKey,
    event: Event & { currentTarget: HTMLInputElement },
  ): void {
    const raw = event.currentTarget.value.trim();
    const formatted = raw.startsWith('#') ? raw : `#${raw}`;
    if (isValidHex(formatted)) {
      applyHexValue(key, formatted);
      event.currentTarget.value = formatted.toLowerCase();
    } else {
      event.currentTarget.value = effective[key];
    }
  }

  function handleApplyPalette(palette: (typeof STARTER_PALETTES)[number]): void {
    flushPendingPersist();
    const modeValues = palette[activeMode];
    const batch: Partial<Record<ColorTokenKey, string>> = { ...modeValues };
    if (modeValues.accent || modeValues['accent-ink']) {
      batch['accent-ink'] = resolvePresetAccentInk(activeMode, modeValues);
    }
    overrides = setColorTokens(activeMode, batch, true);
    syncThemeColor();
  }

  function handleFixAccentContrast(): void {
    overrides = setColorToken(activeMode, 'accent-ink', pickContrastInk(effective.accent), true);
  }

  function handleFixTextContrast(): void {
    overrides = setColorToken(activeMode, 'ink', pickContrastInk(effective.canvas), true);
  }

  async function handleCopyPalette(): Promise<void> {
    const payload = JSON.stringify({ mode: activeMode, tokens: effective }, null, 2);
    await copyToClipboard(payload, { successMessage: `Copied ${activeMode} palette JSON` });
  }

  function handleResetToken(key: ColorTokenKey, label: string): void {
    overrides = resetColorToken(activeMode, key, true);
    if (key === 'canvas') {
      syncThemeColor();
    }
    showToast(`${label} reset to default`, { tone: 'info' });
  }

  function handleResetMode(): void {
    overrides = resetModeColors(activeMode, true);
    syncThemeColor();
    showToast(`Reset ${activeMode} mode colors`, { tone: 'info' });
  }

  function handleResetAll(): void {
    overrides = resetAllColors();
    syncThemeColor();
    showToast('All custom colors reset', { tone: 'info' });
  }
</script>

{#snippet tokenCard(token: (typeof COLOR_TOKENS)[number])}
  {const currentHex = $derived(effective[token.key])}
  {const isCustom = $derived(Object.hasOwn(activeOverrides, token.key))}

  <div
    class="flex items-center justify-between gap-2 rounded-lg border border-border bg-canvas px-2.5 py-2 sm:px-3"
  >
    <label for="{uid}-color-{token.key}" class="min-w-0 flex-1 cursor-pointer">
      <span class="block truncate text-xs font-medium text-ink">{token.label}</span>
    </label>

    <div class="flex shrink-0 items-center gap-1.5">
      <input
        id="{uid}-color-{token.key}"
        type="color"
        value={currentHex}
        oninput={(event) => handleColorInput(token.key, event)}
        onchange={flushPendingPersist}
        aria-label="{token.label} color ({activeMode} mode)"
        class="h-7 w-8 shrink-0 cursor-pointer rounded border border-border bg-transparent p-0.5"
      />

      <input
        type="text"
        aria-label="{token.label} hex value"
        value={currentHex}
        maxlength={7}
        spellcheck={false}
        autocomplete="off"
        oninput={(event) => handleHexInput(token.key, event)}
        onchange={(event) => handleHexChange(token.key, event)}
        class="w-19 rounded border border-border bg-surface px-1.5 py-1 font-mono text-xs text-ink"
      />

      {#if isCustom}
        <button
          type="button"
          onclick={() => handleResetToken(token.key, token.label)}
          aria-label="Reset {token.label} to default"
          title="Reset to default"
          class="flex h-7 items-center justify-center rounded border border-border px-2 text-[11px] font-medium text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink"
        >
          Reset
        </button>
      {/if}
    </div>
  </div>
{/snippet}

<section
  aria-label="Theme color customizer"
  class="w-full space-y-4 rounded-xl border border-border bg-surface p-4 text-left text-ink sm:p-5"
>
  <header class="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
    <div>
      <h2 class="text-base font-semibold">Theme Colors</h2>
      <p class="text-xs text-ink-muted">
        Editing <span class="font-medium capitalize text-ink">{activeMode}</span> mode colors.
      </p>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onclick={() => {
          void handleCopyPalette();
        }}
        class="inline-flex items-center rounded-md border border-border bg-canvas px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-surface-2"
      >
        Copy JSON
      </button>

      {#if modeOverrideCount > 0}
        <button
          type="button"
          onclick={handleResetMode}
          class="rounded-md border border-border bg-canvas px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-surface-2"
        >
          Reset {activeMode} ({modeOverrideCount})
        </button>
      {/if}

      {#if totalOverrideCount > modeOverrideCount}
        <button
          type="button"
          onclick={handleResetAll}
          class="rounded-md border border-danger/30 bg-danger-soft px-2.5 py-1 text-xs font-medium text-danger transition-colors hover:bg-danger/20"
        >
          Reset all
        </button>
      {/if}
    </div>
  </header>

  {#if useTwoTier}
    <div bind:this={presetsWrapEl} class="relative w-full overflow-hidden">
      <!-- Off-flow measurement mirror (0 layout height, Strict-CSP safe) -->
      <div
        bind:this={presetsMeasureEl}
        aria-hidden="true"
        class="pointer-events-none invisible absolute top-0 left-0 flex w-max flex-nowrap items-center gap-1.5"
      >
        <span data-measure-label class="shrink-0 whitespace-nowrap text-xs text-ink-muted">
          Presets:
        </span>
        {#each STARTER_PALETTES as palette (palette.id)}
          <span
            data-measure-preset
            class="shrink-0 whitespace-nowrap rounded-full border border-border px-2.5 py-1 text-xs font-medium"
          >
            {palette.label}
          </span>
        {/each}
        <span
          data-measure-more
          class="shrink-0 whitespace-nowrap rounded-full border border-border px-2.5 py-1 text-xs font-medium"
        >
          More (+{STARTER_PALETTES.length})
        </span>
      </div>

      <!-- Visible Quick Presets: single line when collapsed, wrapped when expanded -->
      <div
        class="flex items-center gap-1.5 {presetsExpanded ? 'flex-wrap' : 'flex-nowrap'}"
      >
        <span class="shrink-0 whitespace-nowrap text-xs text-ink-muted">Presets:</span>

        {#each visiblePalettes as palette (palette.id)}
          {const isSelected = $derived(activePaletteId === palette.id)}
          <button
            type="button"
            aria-pressed={isSelected}
            onclick={() => handleApplyPalette(palette)}
            class="shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:-outline-offset-2 {isSelected
              ? 'border-accent/40 bg-accent-soft text-accent'
              : 'border-border bg-canvas text-ink-muted hover:border-accent/50 hover:text-ink'}"
          >
            {palette.label}
          </button>
        {/each}

        {#if hasPresetOverflow || presetsExpanded}
          <button
            type="button"
            aria-expanded={presetsExpanded}
            onclick={() => {
              presetsExpanded = !presetsExpanded;
            }}
            class="shrink-0 whitespace-nowrap rounded-full border border-accent/35 bg-accent-soft/60 px-2.5 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent-soft focus-visible:-outline-offset-2"
          >
            {presetsExpanded ? 'Collapse' : `More (+${hiddenPresetCount})`}
          </button>
        {/if}
      </div>
    </div>
  {/if}

  {#if contrastWarnings.length > 0}
    <div
      role="status"
      class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-warning"
    >
      <p>
        Low contrast detected ({contrastWarnings.join(', ')}). Aim for 4.5:1 (or APCA Lc 45+) for
        readability.
      </p>

      <div class="flex shrink-0 flex-wrap items-center gap-1.5">
        {#if canvasInkRatio < 4.5 || surfaceInkRatio < 4.5}
          <button
            type="button"
            onclick={handleFixTextContrast}
            class="rounded-md border border-warning/40 bg-canvas px-2 py-1 text-xs font-medium text-ink transition-colors hover:bg-surface-2"
          >
            Auto-fix text
          </button>
        {/if}

        {#if accentContrastLow}
          <button
            type="button"
            onclick={handleFixAccentContrast}
            class="rounded-md border border-warning/40 bg-canvas px-2 py-1 text-xs font-medium text-ink transition-colors hover:bg-surface-2"
          >
            Auto-fix accent text
          </button>
        {/if}
      </div>
    </div>
  {/if}

  {#if useTwoTier && coreTokens.length > 0}
    <div class="space-y-2">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-xs font-semibold uppercase tracking-wide text-ink-muted">
          Core Theme ({coreTokens.length})
        </h3>
        <span class="font-mono text-[11px] text-ink-muted">
          Contrast: Text {canvasInkRatio.toFixed(1)}:1 · Accent Lc {Math.round(accentInkApca)}
        </span>
      </div>

      <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {#each coreTokens as token (token.key)}
          {@render tokenCard(token)}
        {/each}
      </div>
    </div>

    <div class="border-t border-border pt-3">
      <button
        type="button"
        aria-expanded={showAdvanced}
        onclick={() => {
          showAdvanced = !showAdvanced;
        }}
        class="flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1 text-left transition-colors hover:text-ink"
      >
        <span class="text-xs font-semibold uppercase tracking-wide text-ink-muted">
          More Colors ({advancedTokens.length})
          {#if advancedOverrideCount > 0}
            <span class="ml-1.5 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] text-accent">
              {advancedOverrideCount} custom
            </span>
          {/if}
        </span>

        <span class="text-xs font-medium text-accent">
          {showAdvanced ? 'Hide' : 'Customize all 11'}
        </span>
      </button>

      {#if showAdvanced}
        <div class="mt-3 space-y-4">
          {#each COLOR_TOKEN_GROUPS as group (group.id)}
            {const groupTokens = $derived(advancedTokens.filter((token) => token.group === group.id))}

            {#if groupTokens.length > 0}
              <div class="space-y-2">
                <h4 class="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  {group.label}
                </h4>

                <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {#each groupTokens as token (token.key)}
                    {@render tokenCard(token)}
                  {/each}
                </div>
              </div>
            {/if}
          {/each}
        </div>
      {/if}
    </div>
  {:else}
    <div class="space-y-4">
      {#each COLOR_TOKEN_GROUPS as group (group.id)}
        {const groupTokens = $derived(visibleTokens.filter((token) => token.group === group.id))}

        {#if groupTokens.length > 0}
          <div class="space-y-2">
            <h3 class="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {group.label}
            </h3>

            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {#each groupTokens as token (token.key)}
                {@render tokenCard(token)}
              {/each}
            </div>
          </div>
        {/if}
      {/each}
    </div>
  {/if}

  {#if showPreview}
    <div class="flex flex-wrap items-center gap-2 border-t border-border pt-4">
      <span class="rounded-md bg-accent px-3 py-1 text-xs font-medium text-accent-ink">
        Accent
      </span>
      <span class="rounded-md bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
        Soft
      </span>
      <span class="rounded-md bg-success-soft px-2.5 py-1 text-xs font-medium text-success">
        Success
      </span>
      <span class="rounded-md bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning">
        Warning
      </span>
      <span class="rounded-md bg-danger-soft px-2.5 py-1 text-xs font-medium text-danger">
        Danger
      </span>
      <span class="rounded-md bg-info-soft px-2.5 py-1 text-xs font-medium text-info">
        Info
      </span>
    </div>
  {/if}
</section>
