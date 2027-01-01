# 0001: Local-First Self-Hosted OPFS SQLite WASM Architecture

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

This repository (`self-hosted/2-local-sqlite`, Tree 2 of 4) extends `self-hosted/1-local` with a relational on-device database (`@sqlite.org/sqlite-wasm`) and off-main-thread encrypted backups while keeping full infrastructure ownership via Docker + Caddy, zero backend database, and zero COOP/COEP headers.

## Decision

1. **Static Delivery via Caddy & Docker:** Build a Svelte 5 Single Page Application with Bun/Vite (precaching `.wasm` via Workbox) and serve static output from a multi-stage `caddy:2-alpine` container (`try_files {path} /index.html`), isolating `sandbox-demos/` on its own origin (`DEMOS_DOMAIN`).
2. **OPFS SQLite Without COOP/COEP:** Run SQLite WASM inside a dedicated ES module Web Worker (`src/client/shared/db/db.worker.ts`) using `opfs-sahpool` VFS with automatic `:memory:` fallback when OPFS is unavailable.
3. **Multi-Tab Coordination:** Use Web Locks (`navigator.locks`) leader-tab election and `BroadcastChannel` RPC in `src/client/shared/db/sqlite.ts` so only one leader worker holds exclusive OPFS handles, with automatic leader transfer when the active leader tab closes.
4. **Encrypted Portable Backups:** Run `PBKDF2-SHA256` (600,000 iterations) + `AES-GCM` (256-bit) encryption and decryption inside a dedicated Web Crypto Worker (`src/client/shared/storage/crypto.worker.ts`), validating SQLite headers and `PRAGMA quick_check` before persisting imports via `poolUtil.importDb()`.
5. **Strict Content Security Policy:** Configure headers in `infra/caddy/Caddyfile` with `'wasm-unsafe-eval'` in `script-src` for WebAssembly compilation only, `style-src 'self'` (zero `'unsafe-inline'`), `worker-src 'self'`, `manifest-src 'self'`, no COOP/COEP headers, and `/*.svg` isolated under `default-src 'none'; sandbox`.
6. **0%-Idle Motion & Privacy-First Diagnostics:** Keep resting UI at 0% CPU and 0% GPU, store diagnostic errors strictly in an in-memory 50-event ring buffer, and disable diagnostics and optional cookie-free analytics automatically when Global Privacy Control or Do Not Track is enabled.

## Consequences

- **Positive:** Portable container deployment on any VPS with automatic HTTPS via Caddy, relational SQLite persistence, instant multi-tab sync, encrypted portable backups, offline resilience, and zero third-party embed breakage from COOP/COEP.
- **Trade-offs:** Browser storage remains device-local unless exported; upgrade to `self-hosted/3-backend-server` when server-side APIs or cross-device sync are required.
