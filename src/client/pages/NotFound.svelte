<!-- Fallback 404 route rendered when `router.ts` returns `'not-found'`. -->
<script lang="ts">
  import { handleRouteClick, ROUTE_PATHS } from '../router';

  interface Props {
    /** Normalized pathname that failed to match any registered route. */
    path?: string;
  }

  const { path = '/' }: Props = $props();
</script>

<section class="w-full max-w-md space-y-4 rounded-xl border border-border bg-surface p-6 text-center">
  <p class="font-mono text-xs font-semibold uppercase tracking-wider text-accent">404</p>
  <h1 class="text-2xl font-bold tracking-tight text-ink">Page not found</h1>
  <p class="text-sm text-ink-muted">
    No route matches <code class="rounded bg-canvas px-1.5 py-0.5 font-mono text-xs text-ink">{path}</code>.
  </p>
  <div class="pt-2">
    <a
      href={ROUTE_PATHS.landing}
      onclick={handleRouteClick}
      class="inline-block rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink transition-opacity hover:opacity-85"
    >
      Back to Home
    </a>
  </div>
</section>
