[unix]
set shell := ["bash", "-cu"]

[windows]
set shell := ["powershell.exe", "-NoLogo", "-Command"]

# Show all available recipes
default:
    @just --list

# --- Setup & Development ---

# Install dependencies
install:
    bun install

# Start local Vite dev server
dev:
    bun run dev

# Initialize template with project details
init-template:
    bun run init:template

# --- Build & Docker ---

# Build production bundle
build:
    bun run build

# Remove dist/ and Vite cache
clean:
    bun run clean

# Build and preview with Vite
preview: build
    bun run preview

# Build container image via Docker Compose
docker-build:
    bun run docker:build

# Build and start self-hosted Caddy stack
docker-up:
    bun run docker:up

# Stop self-hosted Caddy stack
docker-down:
    bun run docker:down

# Tail Caddy container logs
docker-logs:
    bun run docker:logs

# Validate Caddyfile syntax inside Docker
caddy-validate:
    bun run caddy:validate

# --- Quality & Testing ---

# Run Svelte and TypeScript type-checking
check:
    bun run check

# Run Biome linter and formatter check
lint:
    bun run lint

# Auto-fix Biome lint and formatting issues
lint-fix:
    bun run lint:fix

# Lint Markdown files
lint-md:
    bun run lint:md

# Format codebase with Biome
fmt:
    bun run format

# Run unit tests (Vitest)
test:
    bun run test

# Run unit tests in watch mode
test-watch:
    bun run test:watch

# Run end-to-end tests (Playwright)
test-e2e:
    bun run test:e2e

# Run Playwright E2E tests in interactive UI mode
test-e2e-ui:
    bun run test:e2e:ui

# Run Lighthouse CI audit
audit-lhci:
    bun run audit:lhci

# Run full verification gate
verify: check lint deps-deadcode test build

# Verify and deploy self-hosted container stack
deploy: verify caddy-validate docker-up

# --- Dependency Management ---

# Add a package (e.g. just deps-add -d -E knip)
deps-add +args:
    bun add {{args}}

# Remove a package (e.g. just deps-remove knip)
deps-remove +args:
    bun remove {{args}}

# Create a local patch for a package (e.g. just deps-patch vite)
deps-patch +args:
    bun patch {{args}}

# Link a local package (e.g. just deps-link)
deps-link *args:
    bun link {{args}}

# Scan lockfile for known security vulnerabilities
deps-audit:
    bun run deps:audit

# Check for outdated packages
deps-check:
    bun run deps:check

# Find unused packages in package.json
deps-unused:
    bun run deps:unused

# Full Knip scan for unused files, exports, and types
deps-deadcode:
    bun run deps:deadcode

# Trace why a specific package is installed (e.g. just deps-why vite)
deps-why pkg:
    bun run deps:why {{pkg}}

# Show registry metadata for a package (e.g. just deps-info svelte)
deps-info pkg:
    bun run deps:info {{pkg}}

# List direct installed packages
deps-list:
    bun run deps:list

# List full transitive dependency tree
deps-tree:
    bun run deps:tree

# List packages with blocked lifecycle scripts
deps-untrusted:
    bun run deps:untrusted

# Interactively update dependencies to latest
deps-update:
    bun run deps:update

# Verify project after dependency changes
deps-verify:
    bun run deps:verify

# Clean node_modules + dist and reinstall from bun.lock
deps-reinstall:
    bun run deps:reinstall

# Clear Bun global package cache
deps-cache-clear:
    bun run deps:cache:clear
