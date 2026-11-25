import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['packages/biomech', 'packages/shared', 'apps/api', 'apps/web'],
  },
});
