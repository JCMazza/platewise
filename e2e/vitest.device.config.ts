import { defineConfig } from 'vitest/config';

/** Tests that drive the app on a phone or an emulator. Run by hand with `pnpm e2e:device`, never in CI. */
export default defineConfig({
  test: {
    include: ['device/**/*.e2e.test.ts'],
    environment: 'node',
    // There is one device, and every test changes what is on its screen.
    fileParallelism: false,
    // A second try would hide a step that only works some of the time.
    retry: 0,
    // A cold start of the app and a walk through several screens take a while on an emulator.
    testTimeout: 180_000,
    hookTimeout: 300_000,
  },
});
