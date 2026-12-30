<!--
  Compact offline status pill shown only when the browser loses connectivity.
  PWA service-worker updates are surfaced via `Toaster` in `App.svelte` to avoid duplicate UI.
-->
<script lang="ts">
  let offline = $state(typeof navigator !== 'undefined' ? !navigator.onLine : false);
</script>

<svelte:window
  ononline={() => {
    offline = false;
  }}
  onoffline={() => {
    offline = true;
  }}
/>

{#if offline}
  <div class="flex items-center gap-2" role="status" aria-live="polite">
    <span
      class="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted"
    >
      <span class="h-2 w-2 rounded-full bg-danger" aria-hidden="true"></span>
      Offline
    </span>
  </div>
{/if}
