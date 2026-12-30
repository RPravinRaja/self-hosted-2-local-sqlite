# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-31

### Added

- Initial public MIT-licensed release of the `self-hosted/2-local-sqlite` Svelte 5 + Tailwind CSS v4 + Vite 8 + `vite-plugin-pwa` starter template with on-device SQLite WASM served via Docker and Caddy 2.
- Multi-stage `Dockerfile` (`oven/bun:1.5.0-alpine` builder + `caddy:2-alpine` runner), hardened `docker-compose.yml` (`cap_drop: ALL`, `NET_BIND_SERVICE`, `no-new-privileges:true`), and `infra/caddy/Caddyfile` with auto-HTTPS, loopback `/healthz`, and isolated `DEMOS_DOMAIN` origin.
- Dedicated ES module SQLite worker (`@sqlite.org/sqlite-wasm`, `opfs-sahpool` VFS with `:memory:` fallback), Drizzle ORM schema, Zod validation contracts, Web Locks leader-tab election, and `BroadcastChannel` RPC cross-tab sync.
- Off-main-thread Web Crypto worker (`PBKDF2-SHA256` 600,000 iterations + `AES-GCM` 256-bit) for encrypted `.sqlite` backup export/import, plus raw `.sqlite` and JSON backup/restore controls and OPFS quota monitoring in Settings.
- Strict CSP (`'wasm-unsafe-eval'` for WebAssembly only, `style-src 'self'`, zero COOP/COEP, isolated `/*.svg` sandbox), 1-year HSTS (`max-age=31536000`), and CORP headers in `infra/caddy/Caddyfile`.
- Neutral, text-based responsive shell (`SideNav`, `OverflowPillBar`, `CommandPalette`, `ConfirmDialog`, `ShortcutsDialog`, `Toaster`, `PwaStatusBadge`), 11-token theme customizer, and SQLite-backed Workspace notes CRUD.
- Interactive template initializer (`scripts/init-template.ts`) with name, slug, domain, email, license copyright, Caddy/Compose/Dockerfile values, SQLite lock/channel names, and sidebar monogram updates.
- Unit tests (Vitest), Playwright E2E specs (including multi-tab OPFS sync and offline SQLite), Biome, `svelte-check`, Knip, `markdownlint-cli2`, Git hooks, Dependabot, and GitHub Actions CI/CD workflows (including GHCR container publishing).
