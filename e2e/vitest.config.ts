import { defineConfig } from 'vitest/config';

/**
 * Tests that run the real API as a process and talk to it over HTTP, and the unit tests of the
 * device driver, which need no device. Part of `pnpm test`, and so of CI.
 */
export default defineConfig({
  test: {
    include: ['api/**/*.e2e.test.ts', 'device/**/*.unit.test.ts'],
    environment: 'node',
    // Every file starts servers of its own, so none would get in another's way. One file at a time
    // keeps a small CI machine, busy with the other packages' tests, from stretching a start into a timeout.
    fileParallelism: false,
    // A request takes milliseconds. This is room for a machine under load, not an expected duration.
    testTimeout: 30_000,
    // Hooks start a server, which has to compile the API on a cold cache.
    hookTimeout: 60_000,
  },
});
