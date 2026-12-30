<!--
  Settings route (`/settings`): Modular Bento Grid layout with single-line
  expandable section filter bar (`OverflowPillBar`), appearance controls
  (`ThemeToggle`, `ColorCustomizer`), live storage meter with quota warning,
  portable JSON + OPFS SQLite + encrypted backup/restore/wipe, PWA install + iOS hint,
  and GPC/diagnostics.
-->
<script lang="ts">
  import ColorCustomizer from '$shared/components/ColorCustomizer.svelte';
  import ConfirmDialog from '$shared/components/ConfirmDialog.svelte';
  import OverflowPillBar, { type OverflowPillItem } from '$shared/components/OverflowPillBar.svelte';
  import QuickNavCustomizer from '$shared/components/QuickNavCustomizer.svelte';
  import ThemeToggle from '$shared/components/ThemeToggle.svelte';
  import { clearAllLocalData, downloadBackup, importBackupFile } from '$shared/storage/backup';
  import {
    clearSqliteDatabase,
    downloadEncryptedSqliteBackup,
    downloadSqliteBackup,
    getStorageQuota,
    importEncryptedSqliteFile,
    importSqliteFile,
    requestPersistentStorage,
  } from '$shared/storage/opfs-storage';
  import { getRecentTelemetry, isPrivacySignalEnabled } from '$shared/telemetry';
  import { copyToClipboard } from '$shared/ui/clipboard';
  import { subscribeColors } from '$shared/ui/color-tokens';
  import { isIosSafari } from '$shared/ui/platform';
  import { promptPwaInstall, subscribePwaInstall } from '$shared/ui/pwa-install';
  import {
    type SettingsSectionId,
    subscribeQuickNav,
    subscribeTopTheme,
  } from '$shared/ui/quick-nav';
  import { subscribeTheme } from '$shared/ui/theme-init';
  import { showToast } from '$shared/ui/toast';

  interface Props {
    section?: SettingsSectionId;
    onSectionChange?: (next: SettingsSectionId) => void;
  }

  const { section, onSectionChange }: Props = $props();

  const uid = $props.id();
  const privacySignalActive = isPrivacySignalEnabled();
  const iosSafari = isIosSafari();
  const STORAGE_BUDGET_BYTES = 5 * 1024 * 1024; // Typical 5 MB browser localStorage quota

  const SECTION_TABS: ReadonlyArray<{ readonly id: SettingsSectionId; readonly label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'appearance', label: 'Appearance' },
    { id: 'colors', label: 'Colors' },
    { id: 'quick-nav', label: 'Quick Nav' },
    { id: 'data', label: 'Local Data' },
    { id: 'privacy', label: 'Privacy' },
  ];

  let localSection = $state<SettingsSectionId>('all');
  let tabsExpanded = $state(false);
  let clearConfirmOpen = $state(false);
  let storageBytes = $state(0);
  let canInstall = $state(false);
  let isInstalled = $state(false);
  let opfsPersisted = $state(false);
  let opfsUsageBytes = $state(0);
  let opfsQuotaBytes = $state(0);
  let encPassphrase = $state('');
  let cryptoBusy = $state(false);

  const opfsUsageLabel = $derived(
    opfsUsageBytes >= 1024 * 1024
      ? `${(opfsUsageBytes / (1024 * 1024)).toFixed(1)} MB`
      : `${(opfsUsageBytes / 1024).toFixed(1)} KB`,
  );
  const opfsQuotaLabel = $derived(
    opfsQuotaBytes > 0 ? `${(opfsQuotaBytes / (1024 * 1024)).toFixed(0)} MB` : '',
  );

  async function refreshOpfsQuota(): Promise<void> {
    const info = await getStorageQuota();
    opfsPersisted = info.persisted;
    opfsUsageBytes = info.usageBytes;
    opfsQuotaBytes = info.quotaBytes;
  }

  $effect(() =>
    subscribePwaInstall((state) => {
      canInstall = state.canInstall;
      isInstalled = state.installed;
    }),
  );

  $effect(() => {
    void refreshOpfsQuota();
  });

  const activeSection = $derived<SettingsSectionId>(section ?? localSection);

  const sectionItems = $derived<OverflowPillItem[]>(
    SECTION_TABS.map((tab) => ({
      id: tab.id,
      label: tab.label,
      active: activeSection === tab.id,
    })),
  );

  const storageKb = $derived((storageBytes / 1024).toFixed(1));
  const storagePercent = $derived(
    storageBytes === 0
      ? 0
      : Math.min(100, Math.max(2, Math.round((storageBytes / STORAGE_BUDGET_BYTES) * 100))),
  );
  const storageNearQuota = $derived(storagePercent >= 80);

  const showAppearance = $derived(activeSection === 'all' || activeSection === 'appearance');
  const showColors = $derived(activeSection === 'all' || activeSection === 'colors');
  const showQuickNav = $derived(activeSection === 'all' || activeSection === 'quick-nav');
  const showData = $derived(activeSection === 'all' || activeSection === 'data');
  const showPrivacy = $derived(activeSection === 'all' || activeSection === 'privacy');

  function selectSection(item: OverflowPillItem): void {
    const next = item.id as SettingsSectionId;
    localSection = next;
    onSectionChange?.(next);
  }

  function measureLocalStorage(): number {
    if (typeof window === 'undefined') return 0;
    try {
      let total = 0;
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index);
        if (!key) continue;
        const value = window.localStorage.getItem(key) ?? '';
        total += (key.length + value.length) * 2;
      }
      return total;
    } catch {
      return 0;
    }
  }

  $effect(() => {
    let measureTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
    const refreshNow = (): void => {
      storageBytes = measureLocalStorage();
    };
    const scheduleRefresh = (): void => {
      if (measureTimer !== null) globalThis.clearTimeout(measureTimer);
      measureTimer = globalThis.setTimeout(() => {
        measureTimer = null;
        refreshNow();
      }, 150);
    };

    refreshNow();
    const unsubscribeTheme = subscribeTheme(scheduleRefresh);
    const unsubscribeColors = subscribeColors(scheduleRefresh);
    const unsubscribeQuickNav = subscribeQuickNav(scheduleRefresh);
    const unsubscribeTopTheme = subscribeTopTheme(scheduleRefresh);
    window.addEventListener('storage', scheduleRefresh);

    return () => {
      if (measureTimer !== null) globalThis.clearTimeout(measureTimer);
      unsubscribeTheme();
      unsubscribeColors();
      unsubscribeQuickNav();
      unsubscribeTopTheme();
      window.removeEventListener('storage', scheduleRefresh);
    };
  });

  function handleExport(): void {
    const ok = downloadBackup();
    showToast(
      ok ? 'Local backup exported as JSON.' : 'Could not start backup download in this browser.',
      { tone: ok ? 'success' : 'error' },
    );
  }

  async function handleImport(
    event: Event & { currentTarget: HTMLInputElement },
  ): Promise<void> {
    const input = event.currentTarget;
    const file = input.files?.[0];
    // Reset value so re-importing the same filename triggers `onchange`.
    input.value = '';
    if (!file) return;

    const result = await importBackupFile(file);
    storageBytes = measureLocalStorage();
    showToast(result.message, { tone: result.ok ? 'success' : 'error' });
  }

  async function handleRequestPersist(): Promise<void> {
    opfsPersisted = await requestPersistentStorage();
    showToast(
      opfsPersisted ? 'Persistent OPFS storage granted.' : 'Browser declined persistent storage.',
      { tone: opfsPersisted ? 'success' : 'info' },
    );
  }

  async function handleExportSqlite(): Promise<void> {
    try {
      const ok = await downloadSqliteBackup();
      showToast(ok ? 'SQLite database exported.' : 'Could not start download.', {
        tone: ok ? 'success' : 'error',
      });
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'SQLite export failed.', { tone: 'error' });
    }
  }

  async function handleImportSqlite(
    event: Event & { currentTarget: HTMLInputElement },
  ): Promise<void> {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      await importSqliteFile(file);
      await refreshOpfsQuota();
      showToast('SQLite database restored.', { tone: 'success' });
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'SQLite import failed.', { tone: 'error' });
    }
  }

  async function handleExportEncrypted(): Promise<void> {
    if (cryptoBusy) return;
    if (encPassphrase.length < 8) {
      showToast('Enter a passphrase of at least 8 characters.', { tone: 'error' });
      return;
    }
    cryptoBusy = true;
    try {
      const ok = await downloadEncryptedSqliteBackup(encPassphrase);
      if (ok) {
        encPassphrase = '';
        showToast('Encrypted SQLite backup exported.', { tone: 'success' });
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Encrypted export failed.', {
        tone: 'error',
      });
    } finally {
      cryptoBusy = false;
    }
  }

  async function handleImportEncrypted(
    event: Event & { currentTarget: HTMLInputElement },
  ): Promise<void> {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file || cryptoBusy) return;
    if (encPassphrase.length < 8) {
      showToast('Enter your passphrase (8+ chars) before importing.', { tone: 'error' });
      return;
    }
    cryptoBusy = true;
    try {
      await importEncryptedSqliteFile(file, encPassphrase);
      encPassphrase = '';
      await refreshOpfsQuota();
      showToast('Encrypted SQLite backup restored.', { tone: 'success' });
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Decryption failed.', { tone: 'error' });
    } finally {
      cryptoBusy = false;
    }
  }

  async function executeClearData(): Promise<void> {
    clearConfirmOpen = false;
    clearAllLocalData();
    try {
      await clearSqliteDatabase();
      storageBytes = measureLocalStorage();
      await refreshOpfsQuota();
      showToast('Local data cleared', { tone: 'success' });
    } catch (err: unknown) {
      storageBytes = measureLocalStorage();
      showToast(
        err instanceof Error
          ? `Preferences cleared, but SQLite reset failed: ${err.message}`
          : 'Preferences cleared, but SQLite reset failed.',
        { tone: 'error' },
      );
    }
  }

  async function handleInstallApp(): Promise<void> {
    const outcome = await promptPwaInstall();
    if (outcome === 'accepted') {
      showToast('App installed', { tone: 'success' });
    }
  }

  async function handleCopyDiagnostics(): Promise<void> {
    const events = getRecentTelemetry();
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        privacySignalActive,
        eventCount: events.length,
        events,
      },
      null,
      2,
    );
    await copyToClipboard(payload, {
      successMessage:
        events.length > 0
          ? `Copied ${events.length} diagnostic event(s) as JSON`
          : 'Copied diagnostics JSON (no errors recorded)',
    });
  }
</script>

<section class="w-full space-y-5 text-left">
  <header class="space-y-3">
    <div class="space-y-1">
      <h1 class="text-2xl font-bold tracking-tight text-ink">Settings</h1>
      <p class="text-sm text-ink-muted">
        Customize appearance and manage local-only device storage.
      </p>
    </div>

    <div
      class="w-full border border-border bg-surface p-1.5 {tabsExpanded
        ? 'rounded-2xl'
        : 'rounded-full'}"
    >
      <OverflowPillBar
        items={sectionItems}
        ariaLabel="Settings sections"
        bind:expanded={tabsExpanded}
        onSelect={selectSection}
      />
    </div>
  </header>

  <!-- Modular Bento Grid -->
  <div class="grid w-full grid-cols-1 gap-4 md:grid-cols-2">
    {#if showAppearance}
      <!-- Bento Card 1: Theme Mode -->
      <section
        aria-labelledby="{uid}-theme-heading"
        class="flex flex-col justify-between gap-4 rounded-xl border border-border bg-surface p-4 sm:p-5"
      >
        <div class="space-y-1">
          <h2 id="{uid}-theme-heading" class="text-base font-semibold text-ink">Theme Mode</h2>
          <p class="text-xs text-ink-muted">
            Follow system preference or lock light/dark mode on this device.
          </p>
        </div>

        <div class="flex flex-wrap items-center">
          <ThemeToggle display="full" />
        </div>
      </section>

      <!-- Bento Card 2: Live Preview -->
      <section
        aria-labelledby="{uid}-preview-heading"
        class="space-y-3 rounded-xl border border-border bg-surface p-4 sm:p-5"
      >
        <div class="flex items-center justify-between gap-2">
          <h2 id="{uid}-preview-heading" class="text-base font-semibold text-ink">Live Preview</h2>
          <span class="text-xs text-ink-muted">Live updates</span>
        </div>

        <div class="space-y-3 rounded-lg border border-border bg-canvas p-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p class="text-sm font-medium text-ink">Primary text on canvas</p>
              <p class="text-xs text-ink-muted">Muted helper text</p>
            </div>
            <span class="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-ink">
              Accent
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <span class="rounded-md bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent">
              Soft
            </span>
            <span class="rounded-md bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success">
              Success
            </span>
            <span class="rounded-md bg-warning-soft px-2.5 py-0.5 text-xs font-medium text-warning">
              Warning
            </span>
            <span class="rounded-md bg-danger-soft px-2.5 py-0.5 text-xs font-medium text-danger">
              Danger
            </span>
            <span class="rounded-md bg-info-soft px-2.5 py-0.5 text-xs font-medium text-info">
              Info
            </span>
          </div>
        </div>
      </section>
    {/if}

    {#if showColors}
      <!-- Bento Card 3: Full-Width 2-Tier 11-Variable Color Customizer -->
      <div class="md:col-span-2">
        <ColorCustomizer showPreview={activeSection === 'colors'} />
      </div>
    {/if}

    {#if showQuickNav}
      <!-- Bento Card 4: Full-Width Top Quick Navigation Customizer -->
      <div class="md:col-span-2">
        <QuickNavCustomizer />
      </div>
    {/if}

    {#if showData}
      <!-- Bento Card 5: Local Data & Backup -->
      <section
        aria-labelledby="{uid}-backup-heading"
        class="flex flex-col justify-between gap-4 rounded-xl border border-border bg-surface p-4 sm:p-5"
      >
        <div class="space-y-3">
          <div class="flex items-baseline justify-between gap-2">
            <h2 id="{uid}-backup-heading" class="text-base font-semibold text-ink">
              Local Data &amp; Backup
            </h2>
            <span
              class="font-mono text-xs font-medium {storageNearQuota
                ? 'text-warning'
                : 'text-accent'}"
            >
              {storageKb} KB
            </span>
          </div>

          <progress
            aria-label="Local storage usage"
            max="100"
            value={storagePercent}
            class="h-2 w-full appearance-none overflow-hidden rounded-full bg-canvas [&::-moz-progress-bar]:rounded-full [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-bar]:bg-canvas [&::-webkit-progress-value]:rounded-full {storageNearQuota
              ? '[&::-moz-progress-bar]:bg-warning [&::-webkit-progress-value]:bg-warning'
              : '[&::-moz-progress-bar]:bg-accent [&::-webkit-progress-value]:bg-accent'}"
          ></progress>

          {#if storageNearQuota}
            <p role="status" class="text-xs font-medium text-warning">
              Approaching browser storage limit ({storagePercent}%). Export a backup soon.
            </p>
          {:else}
            <p class="text-xs text-ink-muted">
              Preferences stay in localStorage and workspace notes stay in OPFS SQLite on this
              device. Export a backup before clearing browser storage.
            </p>
          {/if}
        </div>

        <div class="space-y-3">
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onclick={handleExport}
              class="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-opacity hover:opacity-85"
            >
              Export JSON Backup
            </button>

            <label
              for="{uid}-import-file"
              class="relative cursor-pointer rounded-md border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-2 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
            >
              Import JSON Backup
              <input
                id="{uid}-import-file"
                type="file"
                accept="application/json,.json"
                onchange={handleImport}
                class="sr-only"
              />
            </label>

            <button
              type="button"
              onclick={() => {
                clearConfirmOpen = true;
              }}
              class="rounded-md border border-danger/30 bg-danger-soft px-3 py-1.5 text-xs font-medium text-danger transition-colors hover:bg-danger/20"
            >
              Clear Local Data
            </button>

            {#if canInstall}
              <button
                type="button"
                onclick={() => {
                  void handleInstallApp();
                }}
                class="inline-flex items-center rounded-md border border-accent/40 bg-accent-soft px-3 py-1.5 text-xs font-medium text-accent transition-colors hover:bg-accent/20"
              >
                Install App
              </button>
            {:else if isInstalled}
              <span
                class="inline-flex items-center rounded-md bg-success-soft px-2.5 py-1 text-xs font-medium text-success"
              >
                Installed
              </span>
            {/if}
          </div>

          <div class="space-y-2 border-t border-border pt-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-xs font-medium text-ink">
                SQLite Database (OPFS)
                {#if opfsQuotaLabel}
                  <span class="ml-1 font-mono text-[11px] font-normal text-ink-muted">
                    ({opfsUsageLabel} / {opfsQuotaLabel})
                  </span>
                {/if}
              </p>
              {#if !opfsPersisted}
                <button
                  type="button"
                  onclick={() => {
                    void handleRequestPersist();
                  }}
                  class="text-xs font-medium text-accent hover:underline"
                >
                  Request Persistent Storage
                </button>
              {:else}
                <span class="text-xs font-medium text-success">Persistent</span>
              {/if}
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onclick={() => {
                  void handleExportSqlite();
                }}
                class="rounded-md border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-2"
              >
                Export .sqlite
              </button>

              <label
                for="{uid}-import-sqlite"
                class="relative cursor-pointer rounded-md border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-2 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
              >
                Import .sqlite
                <input
                  id="{uid}-import-sqlite"
                  type="file"
                  accept=".sqlite,.sqlite3,.db,application/x-sqlite3"
                  onchange={(e) => {
                    void handleImportSqlite(e);
                  }}
                  class="sr-only"
                />
              </label>
            </div>

            <div class="flex flex-wrap items-center gap-2 pt-1">
              <label for="{uid}-enc-pass" class="sr-only">Encryption passphrase</label>
              <input
                id="{uid}-enc-pass"
                type="password"
                bind:value={encPassphrase}
                placeholder="Passphrase (8+ chars) for encrypted backup"
                autocomplete="off"
                class="min-w-48 flex-1 rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-muted"
              />

              <button
                type="button"
                disabled={cryptoBusy}
                onclick={() => {
                  void handleExportEncrypted();
                }}
                class="rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-2 disabled:opacity-50"
              >
                {cryptoBusy ? 'Working...' : 'Export Encrypted'}
              </button>

              <label
                for="{uid}-import-enc"
                class="relative rounded-md border border-border bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring {cryptoBusy
                  ? 'pointer-events-none opacity-50'
                  : 'cursor-pointer hover:bg-surface-2'}"
              >
                Import Encrypted
                <input
                  id="{uid}-import-enc"
                  type="file"
                  disabled={cryptoBusy}
                  accept="application/json,.json"
                  onchange={(e) => {
                    void handleImportEncrypted(e);
                  }}
                  class="sr-only"
                />
              </label>
            </div>
          </div>

          {#if !canInstall && !isInstalled && iosSafari}
            <p class="text-xs text-ink-muted">
              To install on iOS Safari, tap <strong class="font-medium text-ink">Share</strong> then
              <strong class="font-medium text-ink">Add to Home Screen</strong>.
            </p>
          {/if}
        </div>
      </section>
    {/if}

    {#if showPrivacy}
      <!-- Bento Card 6: Privacy Signals & Diagnostics -->
      <section
        aria-labelledby="{uid}-privacy-heading"
        class="flex flex-col justify-between gap-4 rounded-xl border border-border bg-surface p-4 sm:p-5"
      >
        <div class="space-y-1">
          <h2 id="{uid}-privacy-heading" class="text-base font-semibold text-ink">
            Privacy Signals
          </h2>
          <p class="text-xs text-ink-muted">
            Local-first architecture with zero third-party trackers.
          </p>
        </div>

        <dl class="divide-y divide-border text-xs">
          <div class="flex items-center justify-between gap-3 py-2.5">
            <dt class="text-ink-muted">Storage Mode</dt>
            <dd class="font-medium text-success">Local-only active</dd>
          </div>
          <div class="flex items-center justify-between gap-3 pt-2.5">
            <dt class="text-ink-muted">GPC / Do Not Track</dt>
            <dd class="font-medium text-ink">
              {privacySignalActive ? 'Detected & honored' : 'Not set (local-only active)'}
            </dd>
          </div>
        </dl>

        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <p class="text-[11px] text-ink-muted">
            Diagnostics stay in RAM only and clear on tab close.
          </p>
          <button
            type="button"
            onclick={() => {
              void handleCopyDiagnostics();
            }}
            class="inline-flex shrink-0 items-center rounded-md border border-border bg-canvas px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-surface-2"
          >
            Copy Diagnostics
          </button>
        </div>
      </section>
    {/if}
  </div>

  <ConfirmDialog
    open={clearConfirmOpen}
    title="Clear all local data?"
    message="This resets saved preferences, custom colors, quick navigation, SQLite workspace notes, and scroll positions on this device."
    confirmLabel="Clear Data"
    destructive={true}
    onCancel={() => {
      clearConfirmOpen = false;
    }}
    onConfirm={() => {
      void executeClearData();
    }}
  />
</section>
