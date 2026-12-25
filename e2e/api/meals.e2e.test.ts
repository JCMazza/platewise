import { randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { MAX_SCAN_IMAGES, apiErrorSchema, mealDraftSchema, scaleItem, type FoodItem, type MealDraft, type ScanRequest } from '@platewise/core';
import { usdaCatalog } from '@platewise/core/catalog/usda';
import { beforeAll, describe, expect, it } from 'vitest';
import { startApiServer, type ApiServer } from './server';
import { FULL_SIZE_PICTURE, PHOTO, appOn, recordingFetch } from './support';

/** The demo models make one item of each food named, and the catalogue knows all three. */
const BREAKFAST = 'Scrambled eggs, toast and a banana';
/** The API's limit for a request body, from `apps/api/src/http/app.ts`. */
const MAX_BODY_BYTES = 13 * 1024 * 1024;

let server: ApiServer;

beforeAll(async () => {
  server = await startApiServer();
  return () => server.stop();
});

/** A request without the app's client, for what the client keeps to itself: status, headers and the body as sent. */
async function send(path: string, init?: RequestInit) {
  const response = await fetch(server.url + path, init);
  const body: unknown = await response.json();
  return { status: response.status, headers: response.headers, body };
}

/**
 * Sends the headers of a scan that announce a body of the given size, and nothing after them.
 * Getting an answer at all shows that the API decided on the announced size alone.
 */
function announceBody(bytes: number): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const request = httpRequest(`${server.url}/v1/meals/scan`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': bytes, 'x-device-id': randomUUID() },
      // A connection of its own, dropped below: the request is never finished, so nothing may follow it.
      agent: false,
    });
    request.on('error', reject);
    request.once('response', (response) => {
      let body = '';
      response.setEncoding('utf8').on('data', (text: string) => {
        body += text;
      });
      response.once('end', () => {
        request.destroy();
        resolve({ status: response.statusCode ?? 0, body });
      });
    });
    request.flushHeaders();
  });
}

/** What the bundled catalogue says about the food an item claims to be. Nothing, if it is not from there. */
function catalogueValues({ source }: FoodItem) {
  const food = source.kind === 'usda' ? usdaCatalog().findById(source.fdcId) : undefined;
  return food && { source: { kind: 'usda', fdcId: food.fdcId, name: food.name }, per100g: food.per100g };
}

/** What every analysis has to return here: a valid draft, marked as sample data, with its numbers from the catalogue. */
function expectDemoDraft(draft: MealDraft) {
  expect(mealDraftSchema.parse(draft)).toEqual(draft);
  expect(draft.demo).toBe(true);
  expect(draft.title).not.toBe('');
  expect(draft.items).not.toHaveLength(0);
  expect(draft.items.map(({ source, per100g }) => ({ source, per100g }))).toEqual(draft.items.map(catalogueValues));
}

describe('a server without a model key', () => {
  it('says that it is up and runs on sample data', async () => {
    expect(await send('/health')).toMatchObject({ status: 200, body: { status: 'ok', demo: true } });
  });

  it('sends its security headers with answers and refusals alike', async () => {
    const answers = await Promise.all([send('/health'), send('/no-such-path'), send('/v1/meals/scan', { method: 'POST' })]);
    expect(answers.map(({ status }) => status)).toEqual([200, 404, 400]);
    for (const { headers } of answers) {
      expect(headers.get('x-content-type-options')).toBe('nosniff');
      expect(headers.get('x-frame-options')).toBe('SAMEORIGIN');
      expect(headers.get('referrer-policy')).toBe('no-referrer');
      expect(headers.get('strict-transport-security')).toMatch(/max-age=\d+/);
      expect(headers.has('x-powered-by')).toBe(false);
    }
  });
});

describe('analysing a meal', () => {
  it('drafts a meal from a photo', async () => {
    expectDemoDraft(await appOn(server).scan(PHOTO));
  });

  it('drafts a meal from a description, with one item for each food named', async () => {
    const draft = await appOn(server).describe(BREAKFAST);
    expectDemoDraft(draft);
    expect(draft.items.map(({ name }) => name)).toEqual(['Scrambled eggs', 'Toast', 'Banana']);
  });

  it('revises the items of an earlier answer', async () => {
    const app = appOn(server);
    const draft = await app.scan(PHOTO);
    const revised = await app.revise(draft.items, 'I only ate half of it');
    expectDemoDraft(revised);
    expect(revised.items).toEqual(draft.items.map((item) => scaleItem(item, 0.5)));
  });

  it('takes the largest scan the contract allows', async () => {
    const images = Array.from({ length: MAX_SCAN_IMAGES }, () => FULL_SIZE_PICTURE);
    expectDemoDraft(await appOn(server).scan({ kind: 'video', images }));
  });

  it('serves several phones at the same time', async () => {
    const drafts = await Promise.all(
      Array.from({ length: 8 }, (_, phone) => (phone % 2 === 0 ? appOn(server).scan(PHOTO) : appOn(server).describe(BREAKFAST))),
    );
    drafts.forEach(expectDemoDraft);
    const ids = drafts.flatMap(({ items }) => items.map(({ id }) => id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('consent', () => {
  it('keeps every request on the phone until AI analysis is allowed', async () => {
    const { fetchFn, recorded } = recordingFetch();
    let allowed = false;
    const app = appOn(server, { hasAiConsent: async () => allowed, fetchFn });

    await expect(app.scan(PHOTO)).rejects.toMatchObject({ code: 'consent-required' });
    await expect(app.describe(BREAKFAST)).rejects.toMatchObject({ code: 'consent-required' });
    await expect(app.revise([], 'I only ate half of it')).rejects.toMatchObject({ code: 'consent-required' });
    expect(recorded.requests).toBe(0);

    // The same client gets through once that changes, so the count above was not zero by accident.
    allowed = true;
    await app.describe(BREAKFAST);
    expect(recorded.requests).toBe(1);
  });
});

describe('refusals', () => {
  it('requires a well-formed device id', async () => {
    const app = appOn(server, { deviceId: async () => 'not a device id' });
    await expect(app.describe(BREAKFAST)).rejects.toMatchObject({ code: 'invalid-request' });
  });

  it.each<[string, unknown]>([
    ['no pictures', { kind: 'photo', images: [] }],
    ['a picture of a type it does not take', { kind: 'photo', images: [{ mediaType: 'image/svg+xml', data: 'AAAA' }] }],
    ['picture data that is not base64', { kind: 'photo', images: [{ mediaType: 'image/jpeg', data: '<svg>' }] }],
  ])('rejects a scan with %s', async (_, request) => {
    // The types would not let the app build these. A faulty or hostile client is not held back by them.
    await expect(appOn(server).scan(request as ScanRequest)).rejects.toMatchObject({ code: 'invalid-request' });
  });

  it('rejects a description with nothing in it', async () => {
    await expect(appOn(server).describe('   ')).rejects.toMatchObject({ code: 'invalid-request' });
  });

  it('answers an unknown path with a JSON error, which the app reports as not found', async () => {
    const { status, body } = await send('/v1/meals/guess', { method: 'POST' });
    expect(status).toBe(404);
    expect(apiErrorSchema.parse(body).error.code).toBe('not-found');

    // A mistyped address in a build is how the app would meet this.
    const mistyped = appOn(server, { baseUrl: `${server.url}/api` });
    await expect(mistyped.scan(PHOTO)).rejects.toMatchObject({ code: 'not-found' });
  });

  it('rejects a body that announces more than the size limit, without reading any of it', async () => {
    const { status, body } = await announceBody(MAX_BODY_BYTES + 1);
    expect(status).toBe(400);
    expect(apiErrorSchema.parse(JSON.parse(body)).error).toEqual({ code: 'invalid-request', message: 'The images are too large.' });
  });

  // A refusal that is sent while megabytes are still arriving often never reaches the client: it
  // finds the connection closed where the answer should be, and the app reports "offline". That
  // was four attempts in ten over loopback, until the API began to let a refused upload run out
  // first. A connection lost this way also fails whichever request is sent next.
  describe('while the pictures are still on their way', () => {
    it('tells the app that the body is over the size limit', async () => {
      const tooLarge: ScanRequest = { kind: 'photo', images: [{ mediaType: 'image/jpeg', data: 'A'.repeat(MAX_BODY_BYTES) }] };
      await expect(appOn(server).scan(tooLarge)).rejects.toMatchObject({ code: 'invalid-request', message: 'The images are too large.' });
    });

    it('tells a phone without a proper device id so', async () => {
      const app = appOn(server, { deviceId: async () => 'not a device id' });
      await expect(app.scan({ kind: 'photo', images: [FULL_SIZE_PICTURE] })).rejects.toMatchObject({ code: 'invalid-request' });
    });

    it('tells an app with a mistyped address that the path is unknown', async () => {
      const mistyped = appOn(server, { baseUrl: `${server.url}/api` });
      await expect(mistyped.scan({ kind: 'photo', images: [FULL_SIZE_PICTURE] })).rejects.toMatchObject({ code: 'not-found' });
    });
  });
});
