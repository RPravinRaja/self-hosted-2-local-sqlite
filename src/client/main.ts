/**
 * Client entry point mounted into `#app` in `index.html`.
 *
 * Boot order:
 * 0. `public/theme-boot.js` (blocking `<head>` script) applies `.light`/`.dark` and saved CSS tokens before first paint.
 * 1. Global error listeners capture uncaught runtime & promise errors in RAM diagnostics.
 * 2. `initTheme()` binds OS `prefers-color-scheme` and cross-tab `storage` listeners.
 * 3. `mount(App, { target })` renders the Svelte 5 application tree.
 * 4. `initPwaAutoUpdate()` & `initWebAnalytics()` run after mount so initial paint stays unblocked.
 */

import { mount } from 'svelte';
import { initWebAnalytics, trackError } from '$shared/telemetry';
import { initPwaAutoUpdate } from '$shared/ui/pwa-install';
import { initTheme } from '$shared/ui/theme-init';
import './app.css';
import App from './App.svelte';

window.addEventListener('error', (event) => {
  trackError('window_error', event.error ?? new Error(event.message || 'Unhandled error'));
});

window.addEventListener('unhandledrejection', (event) => {
  trackError('unhandled_rejection', event.reason);
});

initTheme();

const target = document.getElementById('app');
if (!target) {
  throw new Error('Root element #app not found');
}

mount(App, { target });

// Defer SW registration and optional analytics until after mount so startup stays unblocked.
initPwaAutoUpdate();
initWebAnalytics();
