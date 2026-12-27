import { DatabaseSync } from 'node:sqlite';
import type { FoodItem, MealDraft } from '@platewise/core';
import { usdaCatalog } from '@platewise/core/catalog/usda';
import { SqliteMealRepository, type DiaryMeal } from '@/data/meal-repository';
import { SqliteSettingsRepository } from '@/data/settings-repository';
import { eraseDeleted, migrate, type SqlDatabase } from '@/data/sql-database';
import { openDraftStore } from '@/features/draft/unsaved-meal';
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

/** A promise that a test settles when it wants to, for an answer that is still on its way. */
export function deferred<Value>() {
  let resolve!: (value: Value) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<Value>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

/** Ids count on per database, so an app that is opened again on the same data never hands one out twice. */
const idCounts = new WeakMap<SqlDatabase, number>();

/**
 * Everything the app depends on. Give `database` to open the app again on the data of an earlier
 * one: the diary, the settings and an unsaved meal are kept, and everything that only lived in memory is new.
 */
export async function testServices(options: { now?: () => Date; database?: SqlDatabase } = {}) {
  const database = options.database ?? (await testDatabase());
  const meals = new SqliteMealRepository(database);
  const settings = new SqliteSettingsRepository(database);
  const media = fakeMedia();
  const api: jest.Mocked<MealApi> = { scan: jest.fn(), describe: jest.fn(), revise: jest.fn() };
  const barcodes: jest.Mocked<BarcodeLookup> = { find: jest.fn() };
  const newId = () => {
    const count = (idCounts.get(database) ?? 0) + 1;
    idCounts.set(database, count);
    return `id-${count}`;
  };
  const draft = await openDraftStore(database, { api, barcodes, media, meals, newId, now: options.now ?? (() => new Date()) });
  const exportDiary = jest.fn(async (): Promise<void> => undefined);
  const services: AppServices = {
    meals,
    settings,
    eraseDeleted: () => eraseDeleted(database),
    deleteDamagedDiaries: jest.fn(),
    media,
    catalog: usdaCatalog(),
    draft,
    exportDiary,
    newId,
  };
  return { services, api, barcodes, media, meals, settings, draft, database, exportDiary };
}
