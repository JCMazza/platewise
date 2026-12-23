import { usdaCatalog } from '@platewise/core/catalog/usda';
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { openAppDatabase } from '@/data/expo-database';
import { SqliteMealRepository } from '@/data/meal-repository';
import { hasAiConsent, SqliteSettingsRepository } from '@/data/settings-repository';
import { createDraftStore } from '@/features/draft/draft-store';
import type { AppServices } from './app-services';
import { exportDiary } from './export-diary';
import { ExpoMediaService } from './expo-media';
import { HttpMealApi } from './meal-api';
import { OpenFoodFactsLookup } from './open-food-facts';

const DEVICE_ID_KEY = 'device-id';
const API_PORT = 8787;

export async function createAppServices(): Promise<AppServices> {
  const database = await openAppDatabase();
  const meals = new SqliteMealRepository(database);
  const settings = new SqliteSettingsRepository(database);
  const media = new ExpoMediaService();
  const api = new HttpMealApi({
    baseUrl: apiBaseUrl(),
    deviceId,
    hasAiConsent: async () => hasAiConsent(await settings.load()),
  });
  return {
    meals,
    settings,
    media,
    catalog: usdaCatalog(),
    draft: createDraftStore({
      api,
      barcodes: new OpenFoodFactsLookup(randomUUID),
      media,
      meals,
      newId: randomUUID,
      now: () => new Date(),
    }),
    exportDiary: () => exportDiary(meals),
    newId: randomUUID,
  };
}

/** During development the API runs on the same machine as the bundler. */
function apiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (__DEV__ && host) return `http://${host}:${API_PORT}`;
  throw new Error('EXPO_PUBLIC_API_URL is not set');
}

/** A random id for rate limiting. It is not derived from the phone or linked to a person. */
async function deviceId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  if (existing) return existing;
  const created = randomUUID();
  await SecureStore.setItemAsync(DEVICE_ID_KEY, created);
  return created;
}
