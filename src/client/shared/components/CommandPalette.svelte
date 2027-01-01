<!--
  Keyboard-driven Command Palette (`Ctrl+K` / `⌘K`) built on native `<dialog>`.
  Jumps to any route, Settings section, Theme mode, PWA install, or Keyboard Shortcuts.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { getAltKeyLabel } from '$shared/ui/platform';
  import { promptPwaInstall, subscribePwaInstall } from '$shared/ui/pwa-install';
  import type { SettingsSectionId } from '$shared/ui/quick-nav';
  import { setTheme, type ThemeMode } from '$shared/ui/theme-init';
  import { showToast } from '$shared/ui/toast';
  import { navigate, ROUTE_PATHS } from '../../router';

  interface Props {
    open: boolean;
    onClose: () => void;
    onOpenShortcuts: () => void;
    onSelectSettingsSection: (section: SettingsSectionId) => void;
  }

  interface PaletteCommand {
    readonly id: string;
    readonly label: string;
    readonly group: 'Pages' | 'Settings' | 'Theme' | 'Actions';
    readonly keywords: string;
    readonly shortcut?: string;
    readonly run: () => void;
  }

  const { open, onClose, onOpenShortcuts, onSelectSettingsSection }: Props = $props();
  const uid = $props.id();
  const altKey = getAltKeyLabel();

  let dialogEl = $state<HTMLDialogElement | null>(null);
  let inputEl = $state<HTMLInputElement | null>(null);
  let listEl = $state<HTMLDivElement | null>(null);
  let query = $state('');
  let selectedIndex = $state(0);
  let canInstall = $state(false);

  $effect(() =>
    subscribePwaInstall((state) => {
      canInstall = state.canInstall;
    }),
  );

  function goRoute(path: string): void {
    navigate(path);
    onClose();
  }

  function goSettings(section: SettingsSectionId): void {
    onSelectSettingsSection(section);
    const target =
      section === 'all' ? ROUTE_PATHS.settings : `${ROUTE_PATHS.settings}?section=${section}`;
    navigate(target);
    onClose();
  }

  function applyThemeMode(mode: ThemeMode, label: string): void {
    setTheme(mode);
    showToast(`Theme set to ${label}`, { tone: 'info' });
    onClose();
  }

  function openShortcuts(): void {
    onClose();
    onOpenShortcuts();
  }

  async function installApp(): Promise<void> {
    onClose();
    const outcome = await promptPwaInstall();
    if (outcome === 'accepted') {
      showToast('App installed', { tone: 'success' });
    }
  }

  const BASE_COMMANDS: readonly PaletteCommand[] = [
    {
      id: 'route-home',
      label: 'Home',
      group: 'Pages',
      keywords: 'landing start',
      shortcut: `${altKey}+1`,
      run: () => goRoute(ROUTE_PATHS.landing),
    },
    {
      id: 'route-workspace',
      label: 'Workspace',
      group: 'Pages',
      keywords: 'app main notes',
      shortcut: `${altKey}+2`,
      run: () => goRoute(ROUTE_PATHS.workspace),
    },
    {
      id: 'route-support',
      label: 'Help & Support',
      group: 'Pages',
      keywords: 'contact help',
      run: () => goRoute(ROUTE_PATHS.support),
    },
    {
      id: 'route-privacy',
      label: 'Privacy Policy',
      group: 'Pages',
      keywords: 'legal data',
      run: () => goRoute(ROUTE_PATHS.privacy),
    },
    {
      id: 'route-terms',
      label: 'Terms of Service',
      group: 'Pages',
      keywords: 'legal terms',
      run: () => goRoute(ROUTE_PATHS.terms),
    },
    {
      id: 'route-refunds',
      label: 'Refund Policy',
      group: 'Pages',
      keywords: 'legal billing',
      run: () => goRoute(ROUTE_PATHS.refunds),
    },
    {
      id: 'route-licenses',
      label: 'Open Source Licenses',
      group: 'Pages',
      keywords: 'legal notices',
      run: () => goRoute(ROUTE_PATHS.licenses),
    },
    {
      id: 'settings-all',
      label: 'All Settings',
      group: 'Settings',
      keywords: 'preferences config',
      shortcut: `${altKey}+3`,
      run: () => goSettings('all'),
    },
    {
      id: 'settings-appearance',
      label: 'Appearance & Preview',
      group: 'Settings',
      keywords: 'theme display',
      run: () => goSettings('appearance'),
    },
    {
      id: 'settings-colors',
      label: 'Theme Colors',
      group: 'Settings',
      keywords: 'accent palette customizer',
      run: () => goSettings('colors'),
    },
    {
      id: 'settings-quick-nav',
      label: 'Top Quick Navigation',
      group: 'Settings',
      keywords: 'header pills bar',
      run: () => goSettings('quick-nav'),
    },
    {
      id: 'settings-data',
      label: 'Local Data & Backup',
      group: 'Settings',
      keywords: 'export import reset storage',
      run: () => goSettings('data'),
    },
    {
      id: 'settings-privacy',
      label: 'Privacy Signals',
      group: 'Settings',
      keywords: 'telemetry gpc dnt',
      run: () => goSettings('privacy'),
    },
    {
      id: 'theme-system',
      label: 'Theme: System',
      group: 'Theme',
      keywords: 'auto default',
      run: () => applyThemeMode('system', 'System'),
    },
    {
      id: 'theme-light',
      label: 'Theme: Light',
      group: 'Theme',
      keywords: 'day bright white',
      run: () => applyThemeMode('light', 'Light'),
    },
    {
      id: 'theme-dark',
      label: 'Theme: Dark',
      group: 'Theme',
      keywords: 'night black',
      run: () => applyThemeMode('dark', 'Dark'),
    },
    {
      id: 'action-shortcuts',
      label: 'Keyboard Shortcuts',
      group: 'Actions',
      keywords: 'keys help hotkeys',
      shortcut: '?',
      run: openShortcuts,
    },
  ];

  const commands = $derived<readonly PaletteCommand[]>(
    canInstall
      ? [
          ...BASE_COMMANDS,
          {
            id: 'action-install-pwa',
            label: 'Install App',
            group: 'Actions',
            keywords: 'pwa offline desktop mobile download',
            run: () => {
              void installApp();
            },
          },
        ]
      : BASE_COMMANDS,
  );

  const filtered = $derived.by(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.group.toLowerCase().includes(q) ||
        cmd.keywords.includes(q),
    );
  });

  const activeCommandId = $derived.by(() => {
    const cmd = filtered[selectedIndex];
    return cmd ? `${uid}-opt-${cmd.id}` : undefined;
  });

  function scrollActiveIntoView(index: number): void {
    void tick().then(() => {
      const target = listEl?.querySelector<HTMLElement>(`[data-cmd-index="${index}"]`);
      target?.scrollIntoView({ block: 'nearest' });
    });
  }

  $effect(() => {
    const dialog = dialogEl;
    if (!dialog) return;

    if (open) {
      query = '';
      selectedIndex = 0;
      if (!dialog.open) {
        dialog.showModal();
      }
      window.requestAnimationFrame(() => inputEl?.focus());
    } else if (dialog.open) {
      dialog.close();
    }
  });

  $effect(() => {
    const dialog = dialogEl;
    if (!dialog) return;

    let pointerDownOnBackdrop = false;

    const onPointerDown = (event: PointerEvent): void => {
      pointerDownOnBackdrop = event.target === dialog;
    };

    const onBackdropClick = (event: MouseEvent): void => {
      if (pointerDownOnBackdrop && event.target === dialog) {
        onClose();
      }
      pointerDownOnBackdrop = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('click', onBackdropClick);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('click', onBackdropClick);
    };
  });

  $effect(() => {
    if (selectedIndex >= filtered.length) {
      selectedIndex = Math.max(0, filtered.length - 1);
    }
  });

  function handleKeyDown(event: KeyboardEvent): void {
    if (filtered.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      selectedIndex = (selectedIndex + 1) % filtered.length;
      scrollActiveIntoView(selectedIndex);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      selectedIndex = (selectedIndex - 1 + filtered.length) % filtered.length;
      scrollActiveIntoView(selectedIndex);
    } else if (event.key === 'Home') {
      event.preventDefault();
      selectedIndex = 0;
      scrollActiveIntoView(selectedIndex);
    } else if (event.key === 'End') {
      event.preventDefault();
      selectedIndex = filtered.length - 1;
      scrollActiveIntoView(selectedIndex);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      filtered[selectedIndex]?.run();
    }
  }

  function handleCancel(event: Event): void {
    event.preventDefault();
    onClose();
  }
</script>

<dialog
  bind:this={dialogEl}
  aria-label="Command palette"
  oncancel={handleCancel}
  class="mx-auto mt-[min(14vh,6rem)] w-[min(32rem,calc(100%-2rem))] overflow-hidden rounded-2xl border border-border bg-surface p-0 text-ink shadow-xl backdrop:bg-scrim"
>
  <div class="flex items-center gap-2.5 border-b border-border px-3.5 py-2.5">
    <input
      bind:this={inputEl}
      bind:value={query}
      type="text"
      role="combobox"
      aria-expanded={open}
      aria-controls="{uid}-listbox"
      aria-autocomplete="list"
      aria-activedescendant={activeCommandId}
      placeholder="Jump to page, setting, or theme..."
      aria-label="Search commands"
      oninput={() => {
        selectedIndex = 0;
        if (listEl?.parentElement) {
          listEl.parentElement.scrollTop = 0;
        }
      }}
      onkeydown={handleKeyDown}
      class="w-full min-w-0 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
    />
    <kbd
      class="hidden shrink-0 rounded border border-border bg-canvas px-1.5 py-0.5 text-[10px] font-medium text-ink-muted sm:inline"
    >
      ESC
    </kbd>
  </div>

  <div class="max-h-80 overflow-y-auto overscroll-contain p-1.5">
    {#if filtered.length === 0}
      <p class="px-3 py-6 text-center text-xs text-ink-muted">No matching commands.</p>
    {:else}
      <div
        bind:this={listEl}
        id="{uid}-listbox"
        role="listbox"
        aria-label="Commands"
        class="space-y-0.5"
      >
        {#each filtered as cmd, index (cmd.id)}
          {const active = $derived(index === selectedIndex)}
          <button
            id="{uid}-opt-{cmd.id}"
            type="button"
            tabindex={-1}
            role="option"
            aria-selected={active}
            data-cmd-index={index}
            onmouseenter={() => {
              selectedIndex = index;
            }}
            onclick={cmd.run}
            class="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors focus-visible:-outline-offset-2 {active
              ? 'bg-accent-soft text-accent'
              : 'text-ink hover:bg-canvas'}"
          >
            <span class="min-w-0 truncate font-medium">{cmd.label}</span>
            <span class="flex shrink-0 items-center gap-2">
              {#if cmd.shortcut}
                <kbd
                  class="hidden rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-muted sm:inline"
                >
                  {cmd.shortcut}
                </kbd>
              {/if}
              <span class="text-[11px] text-ink-muted">{cmd.group}</span>
            </span>
          </button>
        {/each}
      </div>
    {/if}
  </div>
</dialog>
