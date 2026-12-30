<!--
  Native `<dialog>` confirmation modal replacing browser `window.confirm()`.
  Automatically traps focus, supports Escape + safe backdrop dismiss, and uses a
  flat scrim with zero GPU backdrop-blur.
-->
<script lang="ts">
  interface Props {
    open: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    destructive?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
  }

  const {
    open,
    title,
    message,
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    destructive = false,
    onConfirm,
    onCancel,
  }: Props = $props();

  const uid = $props.id();
  let dialogEl = $state<HTMLDialogElement | null>(null);
  let cancelBtnEl = $state<HTMLButtonElement | null>(null);

  $effect(() => {
    const dialog = dialogEl;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
        // Default focus to Cancel on destructive actions to prevent accidental Enter submits.
        if (destructive) {
          cancelBtnEl?.focus();
        }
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
        onCancel();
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
    onCancel();
  }
</script>

<dialog
  bind:this={dialogEl}
  aria-labelledby="{uid}-title"
  aria-describedby="{uid}-desc"
  oncancel={handleCancel}
  class="m-auto w-[min(26rem,calc(100%-2rem))] rounded-2xl border border-border bg-surface p-0 text-ink shadow-xl backdrop:bg-scrim"
>
  <div class="space-y-4 p-5">
    <div class="space-y-1.5">
      <h2 id="{uid}-title" class="text-base font-semibold text-ink">{title}</h2>
      <p id="{uid}-desc" class="text-sm text-ink-muted">{message}</p>
    </div>

    <div class="flex items-center justify-end gap-2 pt-1">
      <button
        bind:this={cancelBtnEl}
        type="button"
        onclick={onCancel}
        class="rounded-lg border border-border bg-canvas px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-2 sm:text-sm"
      >
        {cancelLabel}
      </button>

      <button
        type="button"
        onclick={onConfirm}
        class="rounded-lg px-3.5 py-2 text-xs font-semibold transition-opacity hover:opacity-90 sm:text-sm {destructive
          ? 'bg-danger text-danger-ink'
          : 'bg-accent text-accent-ink'}"
      >
        {confirmLabel}
      </button>
    </div>
  </div>
</dialog>
