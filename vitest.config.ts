import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts on purpose: the @crxjs plugin is a build-time MV3
// concern and must not run inside the unit-test pipeline.
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    globals: false,
    setupFiles: ['tests/setup.ts'],
  },
});
