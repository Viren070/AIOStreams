import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The built core has import cycles that Node resolves and Vite's runner
    // does not, so Node loads it.
    server: { deps: { external: [/\/core\/dist\//] } },
  },
});
