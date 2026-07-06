import { defineConfig } from 'vite';
import { crx } from '@crxjs/vite-plugin';
import manifest from './manifest.config';

// Build pipeline for the MV3 extension. @crxjs/vite-plugin reads the typed manifest,
// wires up the service worker / popup / options / (later) content-script entry points,
// and emits a spec-compliant dist/manifest.json.
export default defineConfig({
  plugins: [crx({ manifest })],
  build: {
    target: 'es2022',
    sourcemap: true,
    // Keep output readable; extension bundles are small and not perf-critical to ship.
    minify: false,
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
