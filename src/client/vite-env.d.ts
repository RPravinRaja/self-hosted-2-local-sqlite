// Ambient types for Vite (`import.meta.env`, asset imports) and `virtual:pwa-register`.
/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare global {
  interface ImportMetaEnv {
    readonly VITE_APP_NAME?: string;
    readonly VITE_APP_URL?: string;
    readonly VITE_CF_BEACON_TOKEN?: string;
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
}

export {};
