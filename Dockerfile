# syntax=docker/dockerfile:1

FROM oven/bun:1.5.0-alpine AS builder
WORKDIR /app

COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile

COPY index.html svelte.config.js tsconfig.json vite.config.ts ./
COPY public ./public
COPY src ./src

ARG VITE_APP_NAME="App Self-Hosted SQLite"
ARG VITE_APP_URL="http://localhost"
ARG VITE_CF_BEACON_TOKEN=""

ENV VITE_APP_NAME=$VITE_APP_NAME
ENV VITE_APP_URL=$VITE_APP_URL
ENV VITE_CF_BEACON_TOKEN=$VITE_CF_BEACON_TOKEN

RUN bun run build

FROM caddy:2-alpine AS runner

COPY infra/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=builder /app/dist /srv/app
COPY sandbox-demos /srv/demos

EXPOSE 80 443 443/udp

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
