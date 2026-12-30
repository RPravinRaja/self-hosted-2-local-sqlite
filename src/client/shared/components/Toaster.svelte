<!--
  Floating toast stack subscribed to `toast.ts`.
  Non-blocking feedback with auto-dismiss, optional action button, and `aria-live="polite"`.
-->
<script lang="ts">
  import { dismissToast, getToasts, subscribeToasts, type ToastItem } from '../ui/toast';

  let items = $state<readonly ToastItem[]>(getToasts());

  $effect(() =>
    subscribeToasts((next) => {
      items = next;
    }),
  );

  function handleAction(item: ToastItem): void {
    item.action?.onClick();
    dismissToast(item.id);
  }
</script>

<div
  data-toaster
  aria-live="polite"
  aria-atomic="false"
  class="pointer-events-none fixed inset-x-4 bottom-4 z-60 flex flex-col items-center gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:items-end"
>
  {#each items as item (item.id)}
    <div
      role={item.tone === 'error' ? 'alert' : 'status'}
      class="enter-panel pointer-events-auto flex w-full max-w-sm items-center justify-between gap-3 rounded-xl border bg-surface px-3.5 py-2.5 text-sm text-ink shadow-lg {item.tone ===
      'error'
        ? 'border-danger/50'
        : item.tone === 'success'
          ? 'border-success/50'
          : 'border-border'}"
    >
      <div class="flex min-w-0 flex-1 items-center gap-2">
        {#if item.tone === 'success'}
          <span class="h-2 w-2 shrink-0 rounded-full bg-success" aria-hidden="true"></span>
        {/if}
        <p class="min-w-0 wrap-break-word text-xs font-medium sm:text-sm">{item.message}</p>
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        {#if item.action}
          <button
            type="button"
            onclick={() => handleAction(item)}
            class="rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-accent-ink transition-opacity hover:opacity-90"
          >
            {item.action.label}
          </button>
        {/if}

        <button
          type="button"
          aria-label="Dismiss notification"
          onclick={() => dismissToast(item.id)}
          class="rounded-lg px-2 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-canvas hover:text-ink focus-visible:-outline-offset-2"
        >
          Close
        </button>
      </div>
    </div>
  {/each}
</div>
