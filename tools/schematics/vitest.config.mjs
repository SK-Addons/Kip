import { defineConfig } from 'vitest/config';

// Schematic tests run in Node, apart from the app's Angular test setup.
export default defineConfig({
  cacheDir: '../../node_modules/.vite-schematics',
  test: {
    root: import.meta.dirname,
    include: ['**/test/*.spec.ts'],
    environment: 'node'
  }
});
