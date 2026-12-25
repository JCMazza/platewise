import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const DEVICE_ID_KEY = 'device-id';

/**
 * For a phone whose secure storage fails, which some Android phones do. The id only serves to count requests, so without a
 * place to keep it the AI still has to work. It is made once: a new id for every request would be a way around the limit.
 */
let heldInMemory: string | undefined;

/** A random id for rate limiting. It is not derived from the phone or linked to a person. */
export async function deviceId(): Promise<string> {
  try {
    const existing = await SecureStore.getItemAsync(DEVICE_ID_KEY);
    if (existing) return existing;
    const created = randomUUID();
    await SecureStore.setItemAsync(DEVICE_ID_KEY, created);
    return created;
  } catch {
    heldInMemory ??= randomUUID();
    return heldInMemory;
  }
}
