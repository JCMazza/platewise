import { once } from 'node:events';
import { createServer } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startApiServer, type ApiServer } from './server';
import { appOn } from './support';

const NOT_A_KEY = 'not-a-real-key';

/** Takes the port the way the API does, which only works while nobody else holds it, and lets go of it again. */
async function claim(port: number): Promise<void> {
  const listener = createServer().listen(port);
  await once(listener, 'listening');
  listener.close();
  await once(listener, 'close');
}

describe('the API as a process', () => {
  let server: ApiServer;

  beforeAll(async () => {
    // As on a developer's computer or in a CI job that holds a real key. It must not reach the server.
    vi.stubEnv('ANTHROPIC_API_KEY', NOT_A_KEY);
    server = await startApiServer();
    return () => server.stop();
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it('runs on sample data even when a model key is set where it is started from', async () => {
    expect(process.env.ANTHROPIC_API_KEY).toBe(NOT_A_KEY);
    const health = await fetch(`${server.url}/health`);
    expect(await health.json()).toEqual({ status: 'ok', demo: true });
  });

  // The timeout is that of a hook, because this test starts a process within its own time.
  it('does not start with a daily limit of zero, and what it said about that reaches the test', { timeout: 60_000 }, async () => {
    // A failed start is when the output of the process matters most, and the only time anyone reads it.
    const start = startApiServer({ DAILY_SCANS_PER_DEVICE: 0 });
    await expect(start).rejects.toThrow(/stopped before it was ready.*exit code: 1.*DAILY_SCANS_PER_DEVICE/s);
  });

  // Last in this file, because it ends the server the tests above it use.
  it('gives its port back when it is stopped, and the app then reports being offline', async () => {
    await expect(claim(server.port)).rejects.toMatchObject({ code: 'EADDRINUSE' });

    await server.stop();

    await claim(server.port);
    await expect(appOn(server).describe('toast')).rejects.toMatchObject({ code: 'offline' });
  });
});
