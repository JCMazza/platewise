import { clarificationSchema, daySchema, foodItemSchema, mealOriginSchema, mealSlotSchema, scanKindSchema } from '@platewise/core';
import { z } from 'zod';
import type { SqlDatabase } from '@/data/sql-database';
import { createDraftStore, toKeep, type Draft, type DraftDependencies, type DraftStore, type KeptMeal, type OpenRequest } from './draft-store';

/*
 * A phone closes an app that is out of sight whenever it needs the room, and says nothing. So a meal that is not in the diary yet is
 * kept in the database as well, from its first food until it is saved or discarded, and the app goes on with it at the next start.
 * It is one row beside the settings. `Delete all my data` removes it together with them.
 */

const KEY = 'unsaved-meal';

const draftSchema = z.object({
  mealId: z.string().optional(),
  createdAt: z.string().optional(),
  title: z.string().optional(),
  isTitleProposed: z.boolean().optional(),
  isTitleRepeated: z.boolean().optional(),
  day: daySchema,
  slot: mealSlotSchema,
  origin: mealOriginSchema,
  items: z.array(foodItemSchema),
  clarification: clarificationSchema.optional(),
  demo: z.boolean(),
  previewUri: z.string().optional(),
  photo: z.string().optional(),
}) satisfies z.ZodType<Draft>;

const requestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('media'), media: z.object({ kind: scanKindSchema, uri: z.string() }), note: z.string().optional() }),
  z.object({ kind: z.literal('text'), text: z.string() }),
  z.object({ kind: z.literal('barcode'), code: z.string() }),
]) satisfies z.ZodType<OpenRequest>;

const keptSchema = z.object({
  draft: draftSchema,
  opened: draftSchema.optional(),
  correction: z.string(),
  openRequests: z.array(requestSchema),
}) satisfies z.ZodType<KeptMeal>;

/** The store for the meal that is being put together, with the one that was not saved before the app was closed, if there is one. */
export async function openDraftStore(database: SqlDatabase, dependencies: DraftDependencies): Promise<DraftStore> {
  const [row] = await database.all<{ value: string }>('SELECT value FROM settings WHERE key = ?', [KEY]);
  const store = createDraftStore(dependencies, row && read(row.value));
  keep(store, database, row?.value);
  return store;
}

/** A meal that cannot be read any more, after an update of the app for example, must not keep the app from starting. */
function read(value: string): KeptMeal | undefined {
  try {
    return keptSchema.parse(JSON.parse(value));
  } catch (error) {
    console.warn('The unsaved meal could not be read', error);
    return undefined;
  }
}

/** Writes one state after another and leaves out those that are out of date by then: somebody types faster than a phone may write. */
function keep(store: DraftStore, database: SqlDatabase, atStart: string | undefined) {
  let stored = atStart;
  let isWriting = false;
  const latest = () => {
    const kept = toKeep(store.getState());
    return kept && JSON.stringify(kept);
  };
  const write = async () => {
    if (isWriting) return;
    isWriting = true;
    try {
      for (let next = latest(); next !== stored; next = latest()) {
        if (next === undefined) await database.run('DELETE FROM settings WHERE key = ?', [KEY]);
        else await database.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [KEY, next]);
        stored = next;
      }
    } catch (error) {
      // A phone that is full, for example. The meal is still there for as long as the app is, and the next change tries again.
      console.warn('The unsaved meal could not be stored', error);
    } finally {
      isWriting = false;
    }
  };
  store.subscribe(() => void write());
}
