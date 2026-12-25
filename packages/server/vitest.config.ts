import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    server: {
      deps: {
        // Load the built core natively, as the server does. Transformed, its
        // circular imports evaluate in a different order and fail at load.
        external: [/[\\/]packages[\\/]core[\\/]/],
      },
    },
  },
});
