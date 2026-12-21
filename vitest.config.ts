import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@agent-fabric/protocol': fromRoot('./packages/protocol/src/index.ts'),
      '@agent-fabric/digest': fromRoot('./packages/digest/src/index.ts'),
      '@agent-fabric/adapter-sdk': fromRoot('./packages/adapter-sdk/src/index.ts'),
      '@agent-fabric/workspace-resolver': fromRoot('./packages/workspace-resolver/src/index.ts'),
    },
  },
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    coverage: {
      reporter: ['text', 'json-summary'],
    },
  },
});
