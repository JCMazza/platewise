import { usdaCatalog } from '@platewise/core/catalog/usda';
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import { deleteDamagedDiaries, openAppDatabase } from '@/data/expo-database';
import { SqliteMealRepository } from '@/data/meal-repository';
import { hasAiConsent, SqliteSettingsRepository } from '@/data/settings-repository';
import { eraseDeleted } from '@/data/sql-database';
import { openDraftStore } from '@/features/draft/unsaved-meal';
import type { AppServices } from './app-services';
import { deviceId } from './device-id';
import { exportDiary } from './export-diary';
import { ExpoMediaService } from './expo-media';
import { HttpMealApi } from './meal-api';
import { OpenFoodFactsLookup } from './open-food-facts';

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
    eraseDeleted: () => eraseDeleted(database),
    deleteDamagedDiaries,
    media,
    catalog: usdaCatalog(),
    draft: await openDraftStore(database, {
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
