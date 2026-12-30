/**
 * Zero-dependency History API SPA router for Caddy static hosting
 * (requires `try_files {path} /index.html` in `infra/caddy/Caddyfile`).
 *
 * Uses plain pub/sub (no Svelte runes) so it stays framework-agnostic and SSR-safe.
 */

export type RouteId =
  | 'landing'
  | 'workspace'
  | 'settings'
  | 'privacy'
  | 'terms'
  | 'refunds'
  | 'licenses'
  | 'support'
  | 'not-found';

export const APP_TITLE = 'App Self-Hosted SQLite';

/** Canonical pathnames for all registered routes. */
export const ROUTE_PATHS: Readonly<Record<Exclude<RouteId, 'not-found'>, string>> = {
  landing: '/',
  workspace: '/workspace',
  settings: '/settings',
  privacy: '/privacy',
  terms: '/terms',
  refunds: '/refunds',
  licenses: '/licenses',
  support: '/support',
};

const PATH_TO_ROUTE = new Map<string, RouteId>(
  (Object.entries(ROUTE_PATHS) as Array<[Exclude<RouteId, 'not-found'>, string]>).map(
    ([id, path]) => [path, id],
  ),
);

const ROUTE_TITLES: Readonly<Record<RouteId, string>> = {
  landing: APP_TITLE,
  workspace: `Workspace · ${APP_TITLE}`,
  settings: `Settings · ${APP_TITLE}`,
  privacy: `Privacy · ${APP_TITLE}`,
  terms: `Terms · ${APP_TITLE}`,
  refunds: `Refunds · ${APP_TITLE}`,
  licenses: `Licenses · ${APP_TITLE}`,
  support: `Support · ${APP_TITLE}`,
  'not-found': `Not Found · ${APP_TITLE}`,
};

type RouteListener = (pathname: string) => void;
const listeners = new Set<RouteListener>();

/**
 * Strips query/hash suffixes, guarantees a leading slash, and trims trailing
 * slashes (preserving `'/'`).
 *
 * @example
 * normalizePath('/settings/?tab=colors#top') // '/settings'
 * normalizePath('workspace///')              // '/workspace'
 */
export function normalizePath(rawPath: string): string {
  const withoutOrigin = rawPath.split(/[?#]/, 1)[0] ?? '/';
  if (!withoutOrigin || withoutOrigin === '/') return '/';
  const prefixed = withoutOrigin.startsWith('/') ? withoutOrigin : `/${withoutOrigin}`;
  return prefixed.replace(/\/+$/, '') || '/';
}

/** Returns the normalized current pathname, or `'/'` outside a browser environment. */
export function getCurrentPath(): string {
  if (typeof window === 'undefined') return '/';
  return normalizePath(window.location.pathname);
}

/**
 * Matches a pathname to a registered {@link RouteId}, falling back to `'not-found'`.
 *
 * @example
 * matchRoute('/settings/') // 'settings'
 * matchRoute('/missing')   // 'not-found'
 */
export function matchRoute(pathname: string = getCurrentPath()): RouteId {
  return PATH_TO_ROUTE.get(normalizePath(pathname)) ?? 'not-found';
}

/** Syncs `document.title` to the given route (no-op outside a browser environment). */
export function syncDocumentTitle(route: RouteId = matchRoute()): void {
  if (typeof document === 'undefined') return;
  document.title = ROUTE_TITLES[route];
}

function notifyRouteChange(pathname: string): void {
  syncDocumentTitle(matchRoute(pathname));
  for (const listener of listeners) {
    listener(pathname);
  }
}

/**
 * Performs a same-origin client-side navigation via the History API.
 *
 * Silently ignores malformed URLs, cross-origin targets, non-HTTP(S) schemes
 * (such as `javascript:`), and no-op navigations to the current full URL.
 * Scroll position persistence and restoration are managed by the app shell.
 *
 * @param to - Relative path or same-origin URL.
 * @param options.replace - Uses `replaceState` instead of `pushState`.
 *
 * @example
 * navigate('/settings');
 * navigate('/workspace?view=compact', { replace: true });
 */
export function navigate(to: string, options: { replace?: boolean } = {}): void {
  if (typeof window === 'undefined') return;

  let targetUrl: URL;
  try {
    targetUrl = new URL(to, window.location.origin);
  } catch {
    return;
  }

  // Reject cross-origin targets and non-HTTP(S) schemes (e.g. javascript:, data:).
  if (targetUrl.origin !== window.location.origin) return;

  const nextPath = normalizePath(targetUrl.pathname);
  const fullTarget = `${nextPath}${targetUrl.search}${targetUrl.hash}`;
  const currentFull = `${getCurrentPath()}${window.location.search}${window.location.hash}`;

  if (fullTarget === currentFull) return;

  if (options.replace) {
    window.history.replaceState(null, '', fullTarget);
  } else {
    window.history.pushState(null, '', fullTarget);
  }

  notifyRouteChange(nextPath);
}

/**
 * Click handler for internal `<a>` elements. Intercepts unmodified primary-button
 * same-origin clicks while preserving native Ctrl/Cmd/middle-click, `download`,
 * `target="_blank"`, and external link behavior.
 *
 * @example
 * `<a href={ROUTE_PATHS.settings} onclick={handleRouteClick}>Settings</a>`
 */
export function handleRouteClick(event: MouseEvent): void {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }

  const anchor = event.currentTarget;
  if (!(anchor instanceof HTMLAnchorElement)) return;
  if (anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self')) return;
  if (typeof window === 'undefined' || anchor.origin !== window.location.origin) return;

  event.preventDefault();
  navigate(`${anchor.pathname}${anchor.search}${anchor.hash}`);
}

/**
 * Subscribes to both programmatic {@link navigate} calls and browser `popstate`
 * events, and syncs the initial `document.title`.
 *
 * @returns Cleanup function that unregisters the listener and `popstate` handler.
 *
 * @example
 * $effect(() => subscribeRoute((nextPath) => { pathname = nextPath; }));
 */
export function subscribeRoute(listener: RouteListener): () => void {
  listeners.add(listener);

  const onPopState = (): void => {
    const current = getCurrentPath();
    syncDocumentTitle(matchRoute(current));
    listener(current);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', onPopState);
  }

  syncDocumentTitle(matchRoute());

  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('popstate', onPopState);
    }
  };
}
