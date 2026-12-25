import * as SecureStore from 'expo-secure-store';
import { deviceId } from '@/services/device-id';
import { HttpMealApi } from '@/services/meal-api';

jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn() }));
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `random-${++mockIds}` }));

const { getItemAsync, setItemAsync } = jest.mocked(SecureStore);

/** Sends two descriptions and returns the ids the server counts them by. */
async function idsOfTwoRequests() {
  const fetchFn = jest.fn(async (_url: unknown, _init?: RequestInit) => new Response(JSON.stringify({ title: 'Toast', items: [], demo: false })));
  const api = new HttpMealApi({ baseUrl: 'https://api.test', deviceId, hasAiConsent: async () => true, fetchFn: fetchFn as typeof fetch });
  await api.describe('toast');
  await api.describe('more toast');
  return fetchFn.mock.calls.map(([, init]) => new Headers(init?.headers).get('x-device-id'));
}

describe('the id that requests are counted by', () => {
  it('is kept in the secure storage, for the next start of the app too', async () => {
    const kept = new Map<string, string>();
    getItemAsync.mockImplementation(async (key) => kept.get(key) ?? null);
    setItemAsync.mockImplementation(async (key, value) => void kept.set(key, value));
    const [first, second] = await idsOfTwoRequests();
    expect(first).toMatch(/^random-/);
    expect(second).toBe(first);
    expect([...kept.values()]).toEqual([first]);
  });

  it.each([
    ['read', () => getItemAsync.mockRejectedValue(new Error('keystore'))],
    ['written', () => getItemAsync.mockResolvedValue(null)],
  ])('is one and the same for every request when the secure storage cannot be %s, and the AI still works', async (_, breakStorage) => {
    breakStorage();
    setItemAsync.mockRejectedValue(new Error('keystore'));
    const [first, second] = await idsOfTwoRequests();
    expect(first).toMatch(/^random-/);
    expect(second).toBe(first);
  });
});
