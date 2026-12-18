import { defineConfig } from 'vitest/config';

// Tests import the compiled dist/ (built by tsc), because Vitest's compiler drops the
// decorator metadata that Nest's dependency injection needs.
export default defineConfig({ test: { include: ['test/**/*.test.ts'], fileParallelism: false, testTimeout: 20000 } });
