import { DatabaseSync } from 'node:sqlite';
import type { FoodItem, MealDraft } from '@platewise/core';
import { usdaCatalog } from '@platewise/core/catalog/usda';
import { SqliteMealRepository, type DiaryMeal } from '@/data/meal-repository';
import { SqliteSettingsRepository } from '@/data/settings-repository';
import { migrate, type SqlDatabase } from '@/data/sql-database';
import { createDraftStore } from '@/features/draft/draft-store';
import type { AppServices } from '@/services/app-services';
import type { MealApi } from '@/services/meal-api';
import type { CapturedMedia, MediaService } from '@/services/media';
import type { BarcodeLookup } from '@/services/open-food-facts';

/** The real SQL on a real SQLite, only with Node's driver. */
export async function testDatabase(): Promise<SqlDatabase> {
  const connection = new DatabaseSync(':memory:');
  const database: SqlDatabase = {
    run: async (sql, params = []) => {
      connection.prepare(sql).run(...params);
    },
    all: async <Row,>(sql: string, params: (string | number | null)[] = []) => connection.prepare(sql).all(...params) as Row[],
  };
  await migrate(database);
  return database;
}

export function food(id: string, name = id, kcal = 100): FoodItem {
  return {
    id,
    name,
    grams: { low: 80, likely: 100, high: 130 },
    per100g: { kcal, protein: 5, carbs: 10, fat: 4, fiber: 1 },
    source: { kind: 'model-estimate' },
    confidence: 'medium',
    portions: [],
  };
}

export function meal(id: string, overrides: Partial<DiaryMeal> = {}): DiaryMeal {
  return {
    id,
    day: '2026-12-23',
    slot: 'lunch',
    title: `Meal ${id}`,
    origin: 'photo',
    items: [food(`${id}-item`)],
    createdAt: '2026-12-23T12:00:00.000Z',
    ...overrides,
  };
}

export function analysis(items: FoodItem[], overrides: Partial<MealDraft> = {}): MealDraft {
  return { title: 'Curry', items, demo: false, ...overrides };
}

export function fakeMedia(): jest.Mocked<MediaService> {
  return {
    prepare: jest.fn(async (_media: CapturedMedia) => ({ images: [{ mediaType: 'image/jpeg' as const, data: 'AAAA' }], previewUri: 'file:///cache/preview.jpg' })),
    keepPhoto: jest.fn(async (mealId: string, _previewUri: string) => `${mealId}.jpg`),
    photoUri: jest.fn((name: string) => `file:///photos/${name}`),
    deletePhoto: jest.fn(),
    deleteEverything: jest.fn(),
  };
}

export async function testServices(options: { now?: () => Date } = {}) {
  const database = await testDatabase();
  const meals = new SqliteMealRepository(database);
  const settings = new SqliteSettingsRepository(database);
  const media = fakeMedia();
  const api: jest.Mocked<MealApi> = { scan: jest.fn(), describe: jest.fn(), revise: jest.fn() };
  const barcodes: jest.Mocked<BarcodeLookup> = { find: jest.fn() };
  let count = 0;
  const newId = () => `id-${(count += 1)}`;
  const draft = createDraftStore({ api, barcodes, media, meals, newId, now: options.now ?? (() => new Date()) });
  const services: AppServices = { meals, settings, media, catalog: usdaCatalog(), draft, exportDiary: jest.fn(async () => undefined), newId };
  return { services, api, barcodes, media, meals, settings, draft };
}
