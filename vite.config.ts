import { defineConfig } from 'vite';
import { crx } from '@crxjs/vite-plugin';
import manifest from './manifest.config';
import { dynamicWebAccessibleResources } from './build/dynamic-war.mjs';

// Build pipeline for the MV3 extension. @crxjs/vite-plugin reads the typed manifest,
// wires up the service worker / popup / options / content-script entry points, and emits
// a spec-compliant dist/manifest.json. dynamicWebAccessibleResources() then hardens the
// web_accessible_resources entries against fingerprinting (see build/dynamic-war.mjs).
export default defineConfig({
  plugins: [crx({ manifest }), dynamicWebAccessibleResources()],
  build: {
    target: 'es2022',
    sourcemap: true,
    // Keep output readable; extension bundles are small and not perf-critical to ship.
    minify: false,
    rollupOptions: {
      // Standalone onboarding page (opened via chrome.tabs.create on install); not a
      // manifest entry, so it is declared here as an extra HTML input for crxjs/Vite.
      input: { onboarding: 'src/onboarding/index.html' },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
