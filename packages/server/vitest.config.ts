import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['../core/test/setup.ts'],
    env: { BASE_URL: 'http://localhost:3000' },
    server: { deps: { external: [/packages\/core\/dist\//] } },
  },
});
