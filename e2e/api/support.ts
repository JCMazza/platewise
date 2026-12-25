import { randomUUID } from 'node:crypto';
import type { ScanRequest } from '@platewise/core';
import { HttpMealApi, type MealApiOptions } from '../../apps/mobile/src/services/meal-api';
import type { ApiServer } from './server';

/**
 * The client the phone uses, pointed at a server. Unless told otherwise it stands for a phone of
 * its own, with a new device id, whose owner has allowed AI analysis.
 */
export function appOn(server: ApiServer, overrides: Partial<MealApiOptions> = {}): HttpMealApi {
  const deviceId = randomUUID();
  return new HttpMealApi({
    baseUrl: server.url,
    deviceId: async () => deviceId,
    hasAiConsent: async () => true,
    ...overrides,
  });
}

/** A real JPEG of one grey pixel. Demo mode never looks at the picture, but it travels like any other. */
const GREY_PIXEL_JPEG =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/' +
  'wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP//Z';

export const PHOTO: ScanRequest = { kind: 'photo', images: [{ mediaType: 'image/jpeg', data: GREY_PIXEL_JPEG }] };

/** The most base64 the contract takes for one picture: megabytes that take a while to arrive. */
export const FULL_SIZE_PICTURE = { mediaType: 'image/jpeg', data: 'A'.repeat(2_000_000) } as const;

/**
 * The real `fetch`, counting every request and keeping a copy of each answer, so that a test can
 * see what went over the wire and not only what the client made of it.
 */
export function recordingFetch() {
  const recorded = { requests: 0, responses: [] as Response[] };
  const fetchFn: typeof fetch = async (input, init) => {
    recorded.requests += 1;
    const response = await fetch(input, init);
    recorded.responses.push(response.clone());
    return response;
  };
  return { fetchFn, recorded };
}
