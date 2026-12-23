export type SqlValue = string | number | null;

/** The few operations repositories need, so they can run on another SQLite driver in tests. */
export interface SqlDatabase {
  run(sql: string, params?: SqlValue[]): Promise<void>;
  all<Row>(sql: string, params?: SqlValue[]): Promise<Row[]>;
}

/** Append only: a released migration must never change. */
const MIGRATIONS = [
  `CREATE TABLE meals (
     id TEXT PRIMARY KEY NOT NULL,
     day TEXT NOT NULL,
     slot TEXT NOT NULL,
     title TEXT NOT NULL,
     origin TEXT NOT NULL,
     items TEXT NOT NULL,
     photo TEXT,
     created_at TEXT NOT NULL
   )`,
  `CREATE INDEX meals_by_day ON meals (day, created_at)`,
  `CREATE TABLE settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)`,
];

/** The version is stored after every step, so an interrupted upgrade resumes where it stopped. */
export async function migrate(database: SqlDatabase): Promise<void> {
  const [row] = await database.all<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (const [index, sql] of MIGRATIONS.entries()) {
    if (index < current) continue;
    await database.run('BEGIN');
    try {
      await database.run(sql);
      await database.run(`PRAGMA user_version = ${index + 1}`);
      await database.run('COMMIT');
    } catch (error) {
      await database.run('ROLLBACK');
      throw error;
    }
  }
}
