import { defineConfig } from 'vite';
import { crx } from '@crxjs/vite-plugin';
import manifest from './manifest.config';

// Build pipeline for the MV3 extension. @crxjs/vite-plugin reads the typed manifest and
// wires up the service worker / popup / options / onboarding entry points. The content
// script is built separately as a self-contained IIFE (vite.content.config.ts) and is not
// managed by crxjs — so there are no web_accessible_resources at all.
export default defineConfig({
  plugins: [crx({ manifest })],
  build: {
    target: 'es2022',
    sourcemap: true,
    // Keep the crxjs-managed bundles readable; they are small and not per-page-cost.
    minify: false,
    rollupOptions: {
      // Standalone onboarding page (opened via chrome.tabs.create on install).
      input: { onboarding: 'src/onboarding/index.html' },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
