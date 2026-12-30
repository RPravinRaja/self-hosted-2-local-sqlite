# Architecture

Local-first Svelte 5 Progressive Web App with on-device relational SQLite WASM (`opfs-sahpool`), built with Bun/Vite and served from a hardened multi-stage Docker + Caddy 2 container (`try_files {path} /index.html`). User preferences stay in `localStorage` and workspace records stay in OPFS SQLite with zero backend database, zero tracking cookies, zero COOP/COEP headers, and strict Content Security Policy (CSP) compliance.

---

## Directory Structure

```text
infra/caddy/
└── Caddyfile                         # Auto-HTTPS, strict CSP + 'wasm-unsafe-eval' (no COOP/COEP), SPA fallback, demos.* & /healthz
sandbox-demos/
└── example-app/index.html            # Served on isolated DEMOS_DOMAIN origin
src/
├── shared/
│   ├── schemas/
│   │   └── index.ts                  # Shared Zod contracts (Workspace items & EncryptedEnvelope)
│   └── types/                        # Shared TypeScript definitions
└── client/
    ├── main.ts                       # Client bootstrap, global error hooks & startup order
    ├── App.svelte                    # Root shell, skip link, route announcer, shortcuts, modals & toaster
    ├── router.ts                     # Zero-dependency History API SPA router
    ├── app.css                       # Tailwind v4 config, 23 design tokens, focus-ring base & @media print
    ├── vite-env.d.ts                 # Vite & virtual:pwa-register ambient types
    ├── features/
    │   └── workspace/
    │       ├── workspace.repo.ts     # Parameterized SQLite queries & escaped LIKE search
    │       ├── workspace.service.ts  # Zod validation & domain operations
    │       └── workspace.state.svelte.ts # Svelte 5 reactive store with debounced search & seq guard
    ├── pages/
    │   ├── Landing.svelte            # /          — Minimal neutral starter landing view
    │   ├── Workspace.svelte          # /workspace — OPFS SQLite notes CRUD, pin, search & cross-tab sync
    │   ├── Settings.svelte           # /settings  — Bento grid (URL-synced `?section=`): theme, colors, quick nav, JSON/SQLite/encrypted backup, OPFS quota, install & GPC
    │   ├── Privacy.svelte            # /privacy
    │   ├── Terms.svelte              # /terms
    │   ├── Refunds.svelte            # /refunds
    │   ├── Licenses.svelte           # /licenses
    │   ├── Support.svelte            # /support
    │   └── NotFound.svelte           # Fallback 404 view
    └── shared/
        ├── telemetry.ts              # 50-event in-memory diagnostics ring buffer (GPC/DNT-aware)
        ├── db/
        │   ├── db.worker.ts          # ES module worker: SQLite WASM (`opfs-sahpool` / `:memory:`), migrations, `PRAGMA quick_check` & `importDb()`
        │   ├── sqlite.ts             # Web Locks leader-tab election, `BroadcastChannel` RPC, crash recovery & `subscribeDbChanges()`
        │   └── schema.ts             # Drizzle ORM SQLite table definitions (`workspace_items`, `app_meta`)
        ├── storage/
        │   ├── backup.ts             # Allowlisted JSON export, migration, atomic validation, restore & wipe for `localStorage`
        │   ├── opfs-storage.ts       # OPFS quota/persistence helpers & raw/encrypted `.sqlite` export/import
        │   ├── crypto.ts             # Main-thread RPC bridge & crash recovery for Web Crypto Worker
        │   └── crypto.worker.ts      # Off-main-thread `PBKDF2-SHA256` (600k) + `AES-GCM` (256-bit) worker
        ├── components/
        │   ├── SideNav.svelte        # Desktop pinned rail / dynamic sidebar & mobile focus-trapped drawer
        │   ├── OverflowPillBar.svelte # Single-line auto-collapsing pill bar with expandable overflow
        │   ├── QuickNavCustomizer.svelte # Pin, reorder, and toggle top-bar shortcuts & theme switcher
        │   ├── ThemeToggle.svelte    # System / Light / Dark segmented control
        │   ├── ColorCustomizer.svelte # 2-tier 11-token color editor, presets, copy JSON & contrast checks
        │   ├── CommandPalette.svelte # Native `<dialog>` combobox launcher (`Ctrl+K` / `⌘K`) with shortcut hints
        │   ├── ConfirmDialog.svelte  # Native `<dialog>` confirmation modal replacing `window.confirm()`
        │   ├── ShortcutsDialog.svelte # Native `<dialog>` keyboard shortcuts reference (`?`)
        │   ├── Toaster.svelte        # Floating `aria-live` toast queue with action button support
        │   └── PwaStatusBadge.svelte # Compact offline connectivity indicator pill
        └── ui/
            ├── platform.ts           # SSR-safe Apple vs. non-Apple modifier key label helpers
            ├── theme-init.ts         # Runtime theme-mode controller & cross-tab sync
            ├── color-tokens.ts       # Token definitions, contrast math & CSSOM overrides
            ├── quick-nav.ts          # Top-bar shortcut catalog, persistence & pub/sub
            ├── scroll-memory.ts      # Per-route / section scroll offset memory (50-entry LRU)
            ├── toast.ts              # Zero-dependency pub/sub toast notification store
            ├── clipboard.ts          # Async Clipboard API helper with toast feedback
            └── pwa-install.ts        # Workbox SW update polling, offline-ready & `beforeinstallprompt` lifecycle
```

---

## Boot Execution Order

```text
0. public/theme-boot.js (blocking <head> script)
     └─ Applies .light/.dark, color-scheme, active canvas background-color via CSSOM,
        saved CSS custom properties, and <meta name="theme-color"> before first paint.
1. main.ts -> window error / unhandledrejection hooks
     └─ Captures uncaught runtime & async errors into in-memory telemetry (GPC/DNT-aware).
2. main.ts -> initTheme()
     └─ Hydrates theme state, hands inline canvas/color-scheme back to app.css once loaded,
        and attaches OS prefers-color-scheme & cross-tab storage listeners.
3. main.ts -> mount(App, { target: #app })
     └─ Renders shell, SideNav, auto-hiding header pill, CommandPalette, ShortcutsDialog,
        Toaster, and subscribes App.svelte to router.ts (popstate + navigate()).
4. main.ts -> initPwaAutoUpdate() & initWebAnalytics()
     └─ Registers Workbox service worker (precaching `.wasm`), binds install/offline listeners,
        and optionally loads cookie-free analytics after mount when configured.
5. Lazy DB / Crypto Worker Initialization (on first Workspace or Settings SQLite action)
     └─ sqlite.ts runs Web Locks leader election; the elected Leader spawns db.worker.ts
        (opfs-sahpool with :memory: fallback), while Follower tabs proxy queries over
        BroadcastChannel RPC. crypto.worker.ts spawns lazily only for encrypted backups.
```

---

## State & Dependency Flow

Core controllers live in plain TypeScript modules (`*.ts`) using lightweight `Set`-based pub/sub rather than Svelte runes, keeping them framework-agnostic and SSR-safe:

| Module            | Pub/Sub Hook                                                            | Subscribers                                                                | Sync Scope                                        |
| :---------------- | :---------------------------------------------------------------------- | :------------------------------------------------------------------------- | :------------------------------------------------ |
| `router.ts`       | `subscribeRoute`                                                        | `App.svelte`                                                               | Same-tab (`navigate`, `popstate`)                 |
| `theme-init.ts`   | `subscribeTheme`                                                        | `ThemeToggle.svelte`, `Settings.svelte`                                    | Same-tab + cross-tab (`storage`) + OS media query |
| `color-tokens.ts` | `subscribeColors`                                                       | `ColorCustomizer.svelte`, `Settings.svelte`                                | Same-tab + cross-tab (via `theme-init.ts`)        |
| `quick-nav.ts`    | `subscribeQuickNav`, `subscribeTopTheme`                                | `App.svelte`, `QuickNavCustomizer.svelte`, `Settings.svelte`               | Same-tab + cross-tab (`storage`)                  |
| `sqlite.ts`       | `subscribeDbChanges`                                                    | `workspace.state.svelte.ts`                                                | Same-tab + cross-tab (`BroadcastChannel` RPC)     |
| `toast.ts`        | `subscribeToasts`                                                       | `Toaster.svelte`                                                           | Same-tab (max 3 visible, auto-dismiss + actions)  |
| `pwa-install.ts`  | `subscribePwaUpdate`, `subscribePwaOfflineReady`, `subscribePwaInstall` | `App.svelte`, `SideNav.svelte`, `Settings.svelte`, `CommandPalette.svelte` | SW update polling, offline-ready & PWA install    |

### Multi-Tab OPFS & Crypto Architecture

- **Exclusive Leader Ownership:** `opfs-sahpool` opens exclusive `FileSystemSyncAccessHandle` files in OPFS. To prevent Tab 2 from colliding or falling back to `:memory:`, `sqlite.ts` acquires a tab-lifetime exclusive Web Lock (`navigator.locks`). Only the lock holder spawns `db.worker.ts`; all other tabs forward requests to the leader over `BroadcastChannel` and seamlessly promote a new leader if the active leader tab closes.
- **Persistent Validated Imports:** Before replacing the active database, `db.worker.ts` verifies the 16-byte SQLite header magic and runs `PRAGMA quick_check` inside a read-only `:memory:` instance, then commits bytes to OPFS via `poolUtil.importDb()` so restored backups persist across reloads.
- **Off-Main-Thread Encryption:** `crypto.worker.ts` derives non-extractable 256-bit `AES-GCM` keys via `PBKDF2-SHA256` (600,000 iterations) with fresh 16-byte salts and 12-byte IVs, validating decoded byte lengths and enforcing a 50 MB import cap in `opfs-storage.ts`.
- **One-Way Theme Dependency:** `theme-init.ts` imports `color-tokens.ts`. Never import `theme-init.ts` inside `color-tokens.ts`.

---

## Keyboard Shortcuts & Accessibility

| Shortcut        | Action                                                                        |
| :-------------- | :---------------------------------------------------------------------------- |
| `Ctrl+K` / `⌘K` | Toggle `CommandPalette` (also accessible via header & SideNav search buttons) |
| `?`             | Toggle `ShortcutsDialog` (ignored while focused in text inputs)               |
| `Alt+1` / `⌥+1` | Navigate to Home (`/`) using physical `Digit1` key code                       |
| `Alt+2` / `⌥+2` | Navigate to Workspace (`/workspace`) using physical `Digit2` key code         |
| `Alt+3` / `⌥+3` | Navigate to Settings (`/settings`) using physical `Digit3` key code           |
| `Esc`           | Close active `<dialog>`, mobile `SideNav`, or expanded header pill            |

- **Landmark & Route Accessibility:** Includes a keyboard-only **Skip to main content** link targeting `#main-content` and a visually hidden `aria-live="polite"` announcer that speaks updated page titles on SPA route transitions.
- **Focus Management & Recovery:** Native `<dialog>` modals (`CommandPalette`, `ConfirmDialog`, `ShortcutsDialog`) handle focus trapping, `Escape` dismissal, and drag-safe backdrop clicks; destructive `ConfirmDialog` instances default focus to **Cancel**. Route rendering is wrapped in a `pathname`-keyed `<svelte:boundary>` so navigating away clears a failed page automatically.
- **Consistent Focus Rings:** `app.css` sets base `outline-color: var(--ring)` so `transition-colors` never flashes contrasting outlines during rapid `Tab` navigation.

---

## Design Tokens, Print & Sync Invariants

`src/client/app.css` defines **23 CSS custom properties** driven by **11 user-editable `#rrggbb` tokens** (`light-dark()`):

- **Neutrals:** `--canvas`, `--surface`, `--ink`, `--ink-muted`, `--border` (`--surface-2` is derived via `color-mix()`).
- **Brand Accent:** `--accent`, `--accent-ink` (`--accent-soft` is derived via `color-mix()`).
- **Semantic Status:** `--success`, `--warning`, `--danger`, `--info` (`*-soft` derived in CSS; `*-ink` auto-calculated via APCA perceptual contrast in `color-tokens.ts`).
- **Structural:** `--ring` (`var(--accent)`), `--scrim` (flat translucent backdrop; avoids GPU-heavy blur).
- **Print Stylesheet:** An unlayered `@media print` block hides `aside`, `header`, `footer`, `[data-toaster]`, and `[data-print-hide]` controls while forcing high-contrast light output.

> **Sync Invariant:** Whenever any editable token default, storage key, or the `0.3291` APCA crossover changes, keep `src/client/app.css`, `src/client/shared/ui/color-tokens.ts`, `public/theme-boot.js`, and `index.html` aligned—verified automatically by `tests/unit/sync-invariant.test.ts`.
