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

const MAX_BODY_BYTES = 13 * 1024 * 1024;
const MEGABYTE = 1024 * 1024;

/**
 * A request body that arrives piece by piece and only when it is asked for, as an upload does. It
 * remembers how much was asked for, which is how a test sees whether the API read it. Like the
 * app, it says how long it is, unless told to keep that to itself.
 */
function upload(pieces: number, { pieceBytes = 1024, breaksAfter = Infinity, announced = true } = {}) {
  const state = { piecesRead: 0, readToTheEnd: false };
  const length: Record<string, string> = announced ? { 'content-length': String(pieces * pieceBytes) } : {};
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (state.piecesRead === breaksAfter) {
          controller.error(new Error('the client hung up'));
        } else if (state.piecesRead === pieces) {
          state.readToTheEnd = true;
          controller.close();
        } else {
          state.piecesRead += 1;
          controller.enqueue(new Uint8Array(pieceBytes).fill(0x41));
        }
      },
    },
    // Nothing is prepared ahead: a piece is made when a reader asks for one.
    { highWaterMark: 0 },
  );
  const request = (headers: Record<string, string>): RequestInit => ({
    method: 'POST',
    headers: { ...headers, ...length },
    body,
    duplex: 'half',
  });
  return { state, request };
}

describe('HTTP API', () => {
  it('returns a draft that is marked as demo data', async () => {
    const response = await setup().post('/v1/meals/scan', scan);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ demo: true, items: [{ source: { kind: 'usda' } }, {}, {}] });
  });

  it('writes the names of its samples the way a model does, whatever was typed', async () => {
    const response = await setup().post('/v1/meals/describe', { text: 'fried eggs, some toast and a banana' });
    expect(await response.json()).toMatchObject({
      title: 'Fried eggs, some toast and a banana',
      items: [{ name: 'Fried eggs' }, { name: 'Toast' }, { name: 'Banana' }],
    });
  });

  it('names a meal after its foods when the description is too long for a name', async () => {
    const response = await setup().post('/v1/meals/describe', { text: 'porridge with a banana and honey, then toast with butter and a glass of milk' });
    expect(await response.json()).toMatchObject({ title: 'Porridge with a banana, Honey + 2 more' });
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

  // Whoever keeps trying would otherwise use up the limit of others, or their own for the next place they are in.
  it('does not count a request that is refused, neither for the device nor for its address', async () => {
    let address = '203.0.113.1';
    const { post } = setup({ limits: { scans: 2, text: 5, perIp: 3 }, clientIp: () => address });
    const other = { ...DEVICE, 'x-device-id': '11111111-2222-3333-4444-555555555555' };
    const statuses = async (count: number, headers = DEVICE) => {
      const answers = [];
      for (let sent = 0; sent < count; sent += 1) answers.push((await post('/v1/meals/scan', scan, headers)).status);
      return answers;
    };
    // The device is over its own limit after two. A third request is left for the address, for somebody else there.
    expect(await statuses(5)).toEqual([200, 200, 429, 429, 429]);
    expect(await statuses(4, other)).toEqual([200, 429, 429, 429]);
    // That address is used up now. The other device has one of its two left, and still has it somewhere else.
    address = '203.0.113.2';
    expect(await statuses(2, other)).toEqual([200, 429]);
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

// A phone that is still sending its pictures when the answer comes often finds the connection
// closed instead, and tells its owner that it is offline. So a refusal waits for the upload.
describe('an upload that is refused', () => {
  const NO_DEVICE = { 'content-type': 'application/json' };

  it('is received to its end before a phone without a device id is turned away', async () => {
    const { state, request } = upload(40);
    const response = await setup().app.request('/v1/meals/scan', request(NO_DEVICE));
    expect(response.status).toBe(400);
    expect(state).toEqual({ piecesRead: 40, readToTheEnd: true });
  });

  it('is received to its end before the daily limit is named', async () => {
    const { app, post } = setup({ limits: { scans: 1, text: 5, perIp: 100 } });
    await post('/v1/meals/scan', scan);
    const { state, request } = upload(40);
    const response = await app.request('/v1/meals/scan', request(DEVICE));
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({ error: { code: 'quota-exceeded', retryAfterSeconds: 86400 } });
    expect(state.readToTheEnd).toBe(true);
  });

  it('is received to its end when it went to a path that does not exist', async () => {
    const { state, request } = upload(40);
    const response = await setup().app.request('/v1/meals/guess', request(DEVICE));
    expect(response.status).toBe(404);
    expect(state.readToTheEnd).toBe(true);
  });

  it('still gets its answer when the phone hangs up half way', async () => {
    const { state, request } = upload(40, { breaksAfter: 20 });
    const { app, logError } = setup();
    const response = await app.request('/v1/meals/scan', request(NO_DEVICE));
    expect(response.status).toBe(400);
    expect(state.piecesRead).toBe(20);
    expect(logError).not.toHaveBeenCalled();
  });

  it('is not logged as a fault when it does not announce its size and the phone hangs up half way', async () => {
    const { state, request } = upload(40, { breaksAfter: 20, announced: false });
    const { app, logError } = setup();
    const response = await app.request('/v1/meals/scan', request(DEVICE));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: { code: 'invalid-request', message: 'The upload did not arrive in full.' } });
    expect(state.piecesRead).toBe(20);
    expect(logError).not.toHaveBeenCalled();
  });

  it('is logged as a fault when it has arrived without announcing its size and the server then fails', async () => {
    const { state, request } = upload(40, { announced: false });
    const { app, logError } = setup({
      clientIp: () => {
        throw new Error('no address');
      },
    });
    const response = await app.request('/v1/meals/scan', request(DEVICE));
    expect(response.status).toBe(500);
    expect(state.readToTheEnd).toBe(true);
    expect(logError).toHaveBeenCalledOnce();
  });

  it('is not read at all when it announces more than the size limit', async () => {
    const { state, request } = upload(MAX_BODY_BYTES / 1024 + 1);
    const response = await setup().app.request('/v1/meals/scan', request(DEVICE));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: { code: 'invalid-request', message: 'The images are too large.' } });
    expect(state.piecesRead).toBe(0);
  });

  it('is counted while it arrives when it does not announce its size, and stopped at the limit', async () => {
    const { state, request } = upload(20, { pieceBytes: MEGABYTE, announced: false });
    const response = await setup().app.request('/v1/meals/scan', request(DEVICE));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: { code: 'invalid-request', message: 'The images are too large.' } });
    // Thirteen pieces fit. The fourteenth is the one too many, and the rest is never asked for.
    expect(state.piecesRead).toBe(14);
  });

  it('is read once, by the analysis, when it is accepted', async () => {
    const text = new TextEncoder().encode(JSON.stringify(scan));
    let reads = 0;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          reads += 1;
          if (reads === 1) controller.enqueue(text);
          else controller.close();
        },
      },
      { highWaterMark: 0 },
    );
    const response = await setup().app.request('/v1/meals/scan', { method: 'POST', headers: DEVICE, body, duplex: 'half' });
    expect(response.status).toBe(200);
    expect(reads).toBe(2);
  });
});
