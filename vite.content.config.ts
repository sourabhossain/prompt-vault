import { defineConfig } from 'vite';

// Standalone build for the content script — a single self-contained classic IIFE with no
// runtime import() and no web_accessible_resources, so no page CSP or use_dynamic_url
// gating can block it. Runs after the main crxjs build (emptyOutDir:false preserves it);
// build/inject-content-script.mjs then wires it into dist/manifest.json.
//
// Minified: this parses in every frame of every page, so per-page cost matters. Sourcemap
// is off for the shipped build.
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'es2022',
    minify: true,
    sourcemap: false,
    lib: {
      entry: 'src/content/index.ts',
      formats: ['iife'],
      name: 'PromptVaultContent',
      fileName: () => 'content-script.js',
    },
  },
});
