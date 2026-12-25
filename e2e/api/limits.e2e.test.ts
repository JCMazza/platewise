import { MAX_SCAN_IMAGES, apiErrorSchema } from '@platewise/core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { startApiServer, type ApiLimits, type ApiServer } from './server';
import { FULL_SIZE_PICTURE, PHOTO, appOn, recordingFetch } from './support';

const DAY_MS = 86_400_000;
const utcDay = () => Math.floor(Date.now() / DAY_MS);

/**
 * Runs a scenario against a server of its own. The API counts per UTC day, so when midnight passes
 * while a scenario runs, its counters were emptied half way through. What came of it then says
 * nothing, and the scenario runs once more on the new day, against a fresh server.
 */
async function withLimits(limits: ApiLimits, scenario: (server: ApiServer) => Promise<void>): Promise<void> {
  for (;;) {
    const day = utcDay();
    const server = await startApiServer(limits);
    // Also reached when the scenario hangs and the test runs out of time.
    onTestFinished(() => server.stop());
    try {
      await scenario(server);
      return;
    } catch (error) {
      if (utcDay() === day) throw error;
      await server.stop();
    }
  }
}

// Each test starts a server within its own time, which a cold and busy CI machine can stretch.
describe('daily limits', { timeout: 60_000 }, () => {
  it('stops a phone at its scans for the day and says when to come back, while typed meals still work', async () => {
    await withLimits({ DAILY_SCANS_PER_DEVICE: 2 }, async (server) => {
      const { fetchFn, recorded } = recordingFetch();
      const app = appOn(server, { fetchFn });

      await app.scan(PHOTO);
      await app.scan(PHOTO);
      await expect(app.scan(PHOTO)).rejects.toMatchObject({ code: 'quota-exceeded' });

      // What that third scan got back, before the client turned it into an error.
      const refusal = recorded.responses.at(-1);
      expect(refusal?.status).toBe(429);
      const retryAfter = Number(refusal?.headers.get('retry-after'));
      expect(Number.isInteger(retryAfter)).toBe(true);
      expect(retryAfter).toBeGreaterThan(0);
      expect(retryAfter).toBeLessThanOrEqual(DAY_MS / 1000);
      expect(apiErrorSchema.parse(await refusal?.json()).error).toMatchObject({ code: 'quota-exceeded', retryAfterSeconds: retryAfter });

      await expect(app.describe('toast')).resolves.toMatchObject({ demo: true });
    });
  });

  it('names the limit to a phone that is still sending its pictures', async () => {
    await withLimits({ DAILY_SCANS_PER_DEVICE: 1 }, async (server) => {
      const app = appOn(server);
      await app.scan(PHOTO);

      // The largest scan the contract takes, about 12 MB. The refusal is ready long before it has
      // arrived, and sent that early it was lost four times in ten.
      const images = Array.from({ length: MAX_SCAN_IMAGES }, () => FULL_SIZE_PICTURE);
      for (let attempt = 0; attempt < 5; attempt++) {
        await expect(app.scan({ kind: 'video', images })).rejects.toMatchObject({ code: 'quota-exceeded' });
      }
    });
  });

  it('holds every phone behind one address to the limit of that address', async () => {
    await withLimits({ DAILY_REQUESTS_PER_IP: 3 }, async (server) => {
      const first = appOn(server);
      await first.scan(PHOTO);
      await first.describe('toast');
      await appOn(server).describe('toast');

      // A phone that has not asked for anything yet, so all of its own allowance is left.
      const newcomer = appOn(server);
      await expect(newcomer.scan(PHOTO)).rejects.toMatchObject({ code: 'quota-exceeded' });
      await expect(newcomer.describe('toast')).rejects.toMatchObject({ code: 'quota-exceeded' });
    });
  });
});
