<!--
  Home route (`/`): minimal, neutral starter landing view with links to Workspace and Settings.
-->
<script lang="ts">
  import { handleRouteClick, ROUTE_PATHS } from '../router';
</script>

<section class="flex flex-col items-center gap-6 text-center">
  <div class="space-y-2">
    <h1 class="text-4xl font-bold tracking-tight text-ink">App Self-Hosted SQLite</h1>
    <p class="max-w-md text-base text-ink-muted">
      Local-first Svelte 5 PWA with OPFS SQLite WASM self-hosted with Docker and Caddy.
    </p>
  </div>

  <div class="flex flex-wrap items-center justify-center gap-3">
    <a
      href={ROUTE_PATHS.workspace}
      onclick={handleRouteClick}
      class="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition-opacity hover:opacity-90"
    >
      Open Workspace
    </a>
    <a
      href={ROUTE_PATHS.settings}
      onclick={handleRouteClick}
      class="rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-2"
    >
      Settings
    </a>
  </div>
</section>
