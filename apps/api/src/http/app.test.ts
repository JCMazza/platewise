import { usdaCatalog } from '@platewise/core/catalog/usda';
import { describe, expect, it, vi } from 'vitest';
import { MealAnalyzer } from '../analysis/meal-analyzer';
import { DemoMealLanguage, DemoMealVision, FirstCandidateMatcher } from '../providers/demo/demo-models';
import { createApp, type AppDependencies } from './app';
import { InMemoryDailyQuota } from './daily-quota';

const DEVICE = { 'x-device-id': '0f8fad5b-d9cb-469f-a165-70867728950e', 'content-type': 'application/json' };

function setup(overrides: Partial<AppDependencies> = {}) {
  let id = 0;
  const logError = vi.fn();
  const app = createApp({
    analyzer: new MealAnalyzer({
      vision: new DemoMealVision(),
      language: new DemoMealLanguage(),
      matcher: new FirstCandidateMatcher(),
      catalog: usdaCatalog(),
      newId: () => `id-${++id}`,
      onMatcherFailure: logError,
      demo: true,
    }),
    quota: new InMemoryDailyQuota(() => 0),
    limits: { scans: 2, text: 5, perIp: 100 },
    clientIp: () => '203.0.113.1',
    logError,
    demo: true,
    ...overrides,
  });
  const post = (path: string, body: unknown, headers: Record<string, string> = DEVICE) =>
    app.request(path, { method: 'POST', headers, body: JSON.stringify(body) });
  return { app, post, logError };
}

const scan = { kind: 'photo', images: [{ mediaType: 'image/jpeg', data: 'AAAA' }] };

describe('HTTP API', () => {
  it('returns a draft that is marked as demo data', async () => {
    const response = await setup().post('/v1/meals/scan', scan);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ demo: true, items: [{ source: { kind: 'usda' } }, {}, {}] });
  });

  it.each([
    ['no images', { kind: 'photo', images: [] }],
    ['too many images', { kind: 'video', images: Array(7).fill(scan.images[0]) }],
    ['data that is not base64', { kind: 'photo', images: [{ mediaType: 'image/jpeg', data: '<svg>' }] }],
    ['an unsupported type', { kind: 'photo', images: [{ mediaType: 'image/svg+xml', data: 'AAAA' }] }],
  ])('rejects %s', async (_, body) => {
    expect((await setup().post('/v1/meals/scan', body)).status).toBe(400);
  });

  it('requires a device id', async () => {
    expect((await setup().post('/v1/meals/scan', scan, { 'content-type': 'application/json' })).status).toBe(400);
  });

  it('stops at the daily limit and says when to retry', async () => {
    const { post } = setup();
    await post('/v1/meals/scan', scan);
    await post('/v1/meals/scan', scan);
    const response = await post('/v1/meals/scan', scan);
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('86400');
    expect((await post('/v1/meals/describe', { text: 'toast' })).status).toBe(200);
  });

  it('cannot be bypassed by changing the device id', async () => {
    const { post } = setup({ limits: { scans: 10, text: 10, perIp: 1 } });
    await post('/v1/meals/scan', scan);
    const other = { ...DEVICE, 'x-device-id': '11111111-2222-3333-4444-555555555555' };
    expect((await post('/v1/meals/scan', scan, other)).status).toBe(429);
  });

  it('hides unexpected errors from the client but logs them', async () => {
    const analyzer = { describe: () => Promise.reject(new Error('secret detail')) } as unknown as MealAnalyzer;
    const { post, logError } = setup({ analyzer });
    const response = await post('/v1/meals/describe', { text: 'toast' });
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain('secret detail');
    expect(logError).toHaveBeenCalledOnce();
  });

  it('answers unknown paths with a JSON error', async () => {
    const response = await setup().app.request('/nope');
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: 'not-found' } });
  });
});
