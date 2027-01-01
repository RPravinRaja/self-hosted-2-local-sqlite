# self-hosted/2-local-sqlite

**Family:** Self-Hosted (Tree 2 of 4)  
**Stack:** Svelte 5 + Tailwind v4 + Vite PWA + SQLite WASM (`opfs-sahpool`) + Drizzle + Zod + Docker + Caddy 2

## Status

| Layer                                                      | State |
| :--------------------------------------------------------- | :---: |
| Directory Scaffold                                         |  ✅   |
| Dotfiles (`.editorconfig`, `.gitattributes`, `.gitignore`) |  ✅   |
| Toolchain & App Configs                                    |  ✅   |
| Application Source                                         |  ✅   |
| Ops / CI / Deployment                                      |  ✅   |

## Prerequisites

- Bun (or Node.js LTS)
- Docker & Docker Compose (for local Caddy container preview and VPS deployment)

## Environment & Local Config Files

- `.env.example` -> copy to `.env` for local Vite and Caddy Compose variables (`VITE_APP_NAME`, `VITE_APP_URL`, `APP_DOMAIN`, `DEMOS_DOMAIN`, `APP_CSP_UPGRADE`, `VITE_CF_BEACON_TOKEN`)

## Quick Start

```powershell
# 1. Copy this blueprint into a new project folder
Copy-Item -Recurse -Path .\self-hosted\2-local-sqlite -Destination ..\my-new-app
Set-Location ..\my-new-app
git init

# 2. Configure local environment template
Copy-Item .env.example .env -ErrorAction SilentlyContinue

# 3. Install, initialize names/domain, and run dev server
bun install
bun run init:template
bun run dev

# 4. Or validate Caddyfile and run production Docker + Caddy stack locally
bun run caddy:validate
bun run docker:up
```

## Architecture Notes

- **Local-First SQLite WASM:** Runs `@sqlite.org/sqlite-wasm` inside a dedicated ES module Web Worker (`src/client/shared/db/db.worker.ts`) using `opfs-sahpool` VFS—persisting relational data in OPFS with **zero COOP/COEP headers** and automatic `:memory:` fallback.
- **Multi-Tab Sync & Encrypted Backups:** Elects a single leader tab via Web Locks (`navigator.locks`), proxies follower tabs over `BroadcastChannel` RPC (`src/client/shared/db/sqlite.ts`), and provides off-main-thread `PBKDF2-SHA256` + `AES-GCM` encrypted `.sqlite` export/import in Settings.
- **Hardened Caddy Delivery:** Allows `'wasm-unsafe-eval'` in `script-src` for WebAssembly only, keeps `style-src 'self'`, isolates `/*.svg` under `default-src 'none'; sandbox`, serves `sandbox-demos/` on an isolated `DEMOS_DOMAIN`, and exposes a loopback `/healthz` check.

See `ARCHITECTURE.md` for full module boundaries, boot sequence, and sync invariants.

## Next Phase Upgrade

Upgrade to `self-hosted/3-backend-server` to add a stateless backend API server alongside the local-first client.

## License

[MIT](LICENSE) © 2027 Pravin Raja R
