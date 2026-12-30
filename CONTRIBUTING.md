# Contributing

This project is licensed under the MIT License (see `LICENSE`). Contributions are welcome.

## Local Setup

```bash
bun install
bun run dev
```

## Pre-Commit & Pull Request Verification

Run the full verification suite and confirm zero errors or warnings before submitting changes:

```bash
bun run check
bun run lint
bun run test
bun run build
```

Or run `just verify` if `just` is installed.

## Engineering Standards

- **Formatting & Linting:** Enforced via Biome (`biome.json`) and EditorConfig (`.editorconfig`) using UTF-8, LF line endings, and 2-space indentation.
- **Strict Types & Zero Suppressions:** Fix underlying TypeScript, Svelte, and linter errors directly—do not hide them with `@ts-ignore`, `@ts-expect-error`, or `any`.
- **Secrets:** Never commit `.env`, `.dev.vars`, private keys, credentials, or local database files. Update `*.example` templates when adding new keys.
- **Licensing:** By submitting a contribution, you agree that it will be licensed under the MIT License (see `LICENSE`).

## Commit Messages

This repository uses [Conventional Commits](https://www.conventionalcommits.org/) enforced by Commitlint (`commitlint.config.js`):

- `feat:` new feature
- `fix:` bug fix
- `docs:` documentation updates
- `refactor:` code restructuring without behavior changes
- `test:` adding or updating tests
- `chore:` tooling, config, or dependency updates

## Pull Request Workflow

1. Branch from `main` using a clear name (e.g., `feat/offline-export`, `fix/pwa-cache`).
2. Keep pull requests small and focused on one logical change.
3. Update `README.md` and `CHANGELOG.md` (`## [Unreleased]`) for user-facing or config changes.
