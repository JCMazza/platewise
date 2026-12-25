import { mealSchema, type Day, type Meal } from '@platewise/core';
import type { SqlDatabase } from './sql-database';

/** A meal in the diary. `photo` is a file name inside the app's photo folder. */
export type DiaryMeal = Meal & { photo?: string };

export interface MealRepository {
  forDays(from: Day, to: Day): Promise<DiaryMeal[]>;
  find(id: string): Promise<DiaryMeal | undefined>;
  /** The latest meals with different titles, for logging something again. */
  recent(limit: number, search?: string): Promise<DiaryMeal[]>;
  save(meal: DiaryMeal): Promise<void>;
  /** Takes a meal out of the diary, but not yet out of the files of the database: see `deleting.ts`. The same goes for `deleteAll`. */
  delete(id: string): Promise<void>;
  all(): Promise<DiaryMeal[]>;
  deleteAll(): Promise<void>;
}

interface MealRow {
  id: string;
  day: string;
  slot: string;
  title: string;
  origin: string;
  items: string;
  photo: string | null;
  created_at: string;
}

export class SqliteMealRepository implements MealRepository {
  constructor(private readonly database: SqlDatabase) {}

  async forDays(from: Day, to: Day): Promise<DiaryMeal[]> {
    return toMeals(
      await this.database.all<MealRow>('SELECT * FROM meals WHERE day BETWEEN ? AND ? ORDER BY day, created_at', [from, to]),
    );
  }

  async find(id: string): Promise<DiaryMeal | undefined> {
    return toMeals(await this.database.all<MealRow>('SELECT * FROM meals WHERE id = ?', [id]))[0];
  }

  async recent(limit: number, search = ''): Promise<DiaryMeal[]> {
    const pattern = `%${search.trim().replace(/[\\%_]/g, '\\$&')}%`;
    return toMeals(
      // Goes through the diary once, however long it is, and does not carry the foods along while it sorts. With `max` SQLite
      // takes the id from the row that has the latest date.
      await this.database.all<MealRow>(
        `SELECT * FROM meals
         WHERE id IN (
           SELECT id FROM (
             SELECT id, max(created_at) AS latest FROM meals
             WHERE title LIKE ? ESCAPE '\\'
             GROUP BY lower(title)
             ORDER BY latest DESC LIMIT ?
           )
         )
         ORDER BY created_at DESC`,
        [pattern, limit],
      ),
    );
  }

  async save(meal: DiaryMeal): Promise<void> {
    await this.database.run(
      `INSERT INTO meals (id, day, slot, title, origin, items, photo, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET day = excluded.day, slot = excluded.slot, title = excluded.title,
         items = excluded.items, photo = excluded.photo`,
      [meal.id, meal.day, meal.slot, meal.title, meal.origin, JSON.stringify(meal.items), meal.photo ?? null, meal.createdAt],
    );
  }

  async delete(id: string): Promise<void> {
    await this.database.run('DELETE FROM meals WHERE id = ?', [id]);
  }

  async all(): Promise<DiaryMeal[]> {
    return toMeals(await this.database.all<MealRow>('SELECT * FROM meals ORDER BY day, created_at'));
  }

  async deleteAll(): Promise<void> {
    await this.database.run('DELETE FROM meals');
  }
}

/** One unreadable row must not take the whole diary down with it; it stays in the database. */
function toMeals(rows: MealRow[]): DiaryMeal[] {
  return rows.flatMap((row) => {
    try {
      const meal = mealSchema.parse({ ...row, items: JSON.parse(row.items), createdAt: row.created_at });
      return [row.photo ? { ...meal, photo: row.photo } : meal];
    } catch (error) {
      console.warn(`Skipped unreadable meal ${row.id}`, error);
      return [];
    }
  });
}
