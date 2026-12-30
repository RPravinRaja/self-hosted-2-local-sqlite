<!--
  Native `<dialog>` listing global keyboard shortcuts (`?`).
  Flat scrim with zero GPU backdrop-blur, Escape/safe backdrop dismiss, and auto focus management.
-->
<script lang="ts">
  import { getAltKeyLabel, getModKeyLabel } from '../ui/platform';

  interface Props {
    open: boolean;
    onClose: () => void;
  }

  interface ShortcutRow {
    readonly keys: readonly string[];
    readonly description: string;
  }

  const { open, onClose }: Props = $props();
  const uid = $props.id();

  const modKey = getModKeyLabel();
  const altKey = getAltKeyLabel();

  const SHORTCUTS: readonly ShortcutRow[] = [
    { keys: [modKey, 'K'], description: 'Open Command Palette' },
    { keys: ['?'], description: 'Show Keyboard Shortcuts' },
    { keys: [altKey, '1'], description: 'Go to Home' },
    { keys: [altKey, '2'], description: 'Go to Workspace' },
    { keys: [altKey, '3'], description: 'Go to Settings' },
    { keys: ['Esc'], description: 'Close active dialog or menu' },
  ];

  let dialogEl = $state<HTMLDialogElement | null>(null);
  let closeBtnEl = $state<HTMLButtonElement | null>(null);

  $effect(() => {
    const dialog = dialogEl;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
        closeBtnEl?.focus();
      }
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

  function handleCancel(event: Event): void {
    event.preventDefault();
    onClose();
  }
</script>

<dialog
  bind:this={dialogEl}
  aria-labelledby="{uid}-title"
  oncancel={handleCancel}
  class="m-auto w-[min(26rem,calc(100%-2rem))] rounded-2xl border border-border bg-surface p-0 text-ink shadow-xl backdrop:bg-scrim"
>
  <div class="space-y-4 p-5">
    <div class="flex items-center justify-between gap-3 border-b border-border pb-3">
      <h2 id="{uid}-title" class="text-base font-semibold text-ink">Keyboard Shortcuts</h2>

      <button
        bind:this={closeBtnEl}
        type="button"
        aria-label="Close shortcuts"
        onclick={onClose}
        class="rounded-lg px-2 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-canvas hover:text-ink"
      >
        Close
      </button>
    </div>

    <ul class="divide-y divide-border text-sm">
      {#each SHORTCUTS as row (row.description)}
        <li class="flex items-center justify-between gap-3 py-2.5">
          <span class="text-xs text-ink-muted sm:text-sm">{row.description}</span>
          <span class="flex shrink-0 items-center gap-1">
            {#each row.keys as key (key)}
              <kbd
                class="rounded-md border border-border bg-canvas px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink"
              >
                {key}
              </kbd>
            {/each}
          </span>
        </li>
      {/each}
    </ul>
  </div>
</dialog>
