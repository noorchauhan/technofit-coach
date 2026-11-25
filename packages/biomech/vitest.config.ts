import { defineProject } from 'vitest/config';
export default defineProject({ test: { name: 'biomech', include: ['test/**/*.test.ts'] } });
