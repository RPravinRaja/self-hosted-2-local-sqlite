# AGENTS.md

Instructions for AI coding assistants working in this repository (`self-hosted/2-local-sqlite`).

## Stack

- **Frontend:** Svelte 5 + Tailwind CSS v4 + Vite 8 + `vite-plugin-pwa`
- **Local Database & Crypto:** `@sqlite.org/sqlite-wasm` (`opfs-sahpool` VFS + Web Locks leader election + `BroadcastChannel` RPC), Drizzle ORM (`drizzle-orm/sqlite-core`), Zod, and Web Crypto Worker (`PBKDF2-SHA256` + `AES-GCM`)
- **Hosting:** Docker multi-stage build + Caddy 2 (`Dockerfile`, `docker-compose.yml`, `infra/caddy/Caddyfile`)
- **Tooling:** Bun, TypeScript 6 (strict), Biome 2, Vitest, Playwright, `just`

## Verification Commands

Always run these before finishing a task and ensure zero errors or warnings:

```bash
bun run check
bun run lint
bun run deps:deadcode
bun run test
bun run build
```

## Hard Rules

1. **Fix Root Causes, Never Suppress:** Do not silence compiler, `svelte-check`, or Biome errors with `@ts-ignore`, `@ts-expect-error`, `any`, or lint-ignore comments.
2. **Svelte 5 Runes Only:** Use Svelte 5 runes (`$state`, `$derived`, `$effect`, `$props`) instead of legacy Svelte 4 syntax (`export let`, `$:`).
3. **Zero COOP/COEP:** Keep SQLite WASM on `opfs-sahpool` inside `src/client/shared/db/db.worker.ts` coordinated by leader-tab Web Locks in `src/client/shared/db/sqlite.ts`—never add `Cross-Origin-Opener-Policy` or `Cross-Origin-Embedder-Policy` headers.
4. **Strict CSP:** Keep `style-src 'self'` (no `'unsafe-inline'`), `'wasm-unsafe-eval'` in `script-src` for WebAssembly only, and serve `/*.svg` under `Content-Security-Policy: default-src 'none'; sandbox` in `infra/caddy/Caddyfile`.
5. **Formatting & Line Endings:** Preserve UTF-8 (no BOM), LF line endings, and 2-space indentation enforced by `.editorconfig` and `biome.json`.
6. **Secret Hygiene:** Never read, print, or commit `.env`, private keys, `volumes/`, or local `.sqlite` dumps. Update `.env.example` whenever adding configuration keys.
7. **Conventional Commits & Docs:** Use Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`) and update `README.md`, `ARCHITECTURE.md`, or `CHANGELOG.md` when changing commands, configuration, or user-facing behavior.

## Assets & Motion Rules

- **Neutral Starter UI:** Keep UI controls text-based and semantic with zero bundled brand images or inline SVG markup; add your own favicon, PWA icons, and social preview images in `public/`.
- **Motion:** Keep motion minimal and reduced-motion safe (`prefers-reduced-motion: reduce`), with zero idle background animation.
