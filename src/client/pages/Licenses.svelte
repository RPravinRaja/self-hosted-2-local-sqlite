<!-- Third-Party Licenses route (`/licenses`): lists bundled open-source runtime packages. -->
<script lang="ts">
  const NOTICES: ReadonlyArray<{
    readonly name: string;
    readonly license: string;
    readonly url: string;
  }> = [
    { name: 'Svelte', license: 'MIT', url: 'https://github.com/sveltejs/svelte' },
    { name: 'Tailwind CSS', license: 'MIT', url: 'https://github.com/tailwindlabs/tailwindcss' },
    {
      name: 'Workbox (via vite-plugin-pwa)',
      license: 'MIT',
      url: 'https://github.com/GoogleChrome/workbox',
    },
    {
      name: 'SQLite WASM (@sqlite.org/sqlite-wasm)',
      license: 'Apache-2.0 / Public Domain',
      url: 'https://github.com/sqlite/sqlite-wasm',
    },
    { name: 'Zod', license: 'MIT', url: 'https://github.com/colinhacks/zod' },
    {
      name: 'Drizzle ORM',
      license: 'Apache-2.0',
      url: 'https://github.com/drizzle-team/drizzle-orm',
    },
  ];
</script>

<article class="w-full max-w-2xl space-y-5 text-left">
  <header class="space-y-1 border-b border-border pb-4">
    <h1 class="text-2xl font-bold tracking-tight text-ink">Third-Party Licenses</h1>
    <p class="text-xs text-ink-muted">
      Open-source runtime components bundled with this application
    </p>
  </header>

  <p class="text-sm text-ink-muted">
    Open-source licenses listed below apply strictly to their respective third-party packages.
  </p>

  <div class="divide-y divide-border rounded-xl border border-border bg-surface">
    {#each NOTICES as item (item.name)}
      <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
        <div>
          <p class="font-medium text-ink">{item.name}</p>
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            class="rounded-sm text-xs text-accent hover:underline"
          >
            {item.url}
          </a>
        </div>
        <span class="rounded-md bg-canvas px-2 py-0.5 font-mono text-xs text-ink-muted">
          {item.license}
        </span>
      </div>
    {/each}
  </div>
</article>
