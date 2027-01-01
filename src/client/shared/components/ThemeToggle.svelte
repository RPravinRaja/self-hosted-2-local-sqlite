<!--
  Responsive System / Light / Dark capsule switcher.
  Subscribes to `theme-init.ts` so all mounted instances stay synced across tabs and resets.
-->
<script lang="ts">
  import { getStoredTheme, setTheme, subscribeTheme, type ThemeMode } from '../ui/theme-init';

  interface Props {
    /** Controls button density: `'responsive'` (default), `'full'`, or `'compact'`. */
    display?: 'responsive' | 'full' | 'compact';
  }

  const { display = 'responsive' }: Props = $props();

  const OPTIONS: readonly { value: ThemeMode; label: string }[] = [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];

  let mode = $state<ThemeMode>(getStoredTheme());

  $effect(() => {
    mode = getStoredTheme();
    return subscribeTheme((next) => {
      mode = next;
    });
  });

  function selectMode(next: ThemeMode): void {
    if (mode === next) return;
    mode = next;
    setTheme(next);
  }

  const buttonPaddingClass = $derived(
    display === 'compact'
      ? 'px-2 py-0.5 text-[11px]'
      : display === 'full'
        ? 'px-2.5 py-1'
        : 'px-2 py-0.5 text-[11px] sm:px-2.5 sm:py-1 sm:text-xs',
  );
</script>

<fieldset class="m-0 border-0 p-0">
  <legend class="sr-only">Color theme</legend>
  <div
    class="inline-flex items-center rounded-full border border-border bg-surface p-0.5 text-xs font-medium"
  >
    {#each OPTIONS as option (option.value)}
      {const active = $derived(mode === option.value)}
      <button
        type="button"
        title={option.label}
        aria-pressed={active}
        onclick={() => selectMode(option.value)}
        class="inline-flex items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring {buttonPaddingClass} {active
          ? 'bg-accent-soft text-accent ring-1 ring-inset ring-accent/30'
          : 'text-ink-muted hover:text-ink'}"
      >
        <span>{option.label}</span>
      </button>
    {/each}
  </div>
</fieldset>
