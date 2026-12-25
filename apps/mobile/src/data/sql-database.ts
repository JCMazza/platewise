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

/**
 * Takes what was deleted out of the database files as well. SQLite on its own only marks the room of a
 * deleted row as free: the words stay readable in the file and in the log beside it, for anyone who can read
 * the app's files and, on an iPhone, in a backup of the phone.
 *
 * VACUUM writes the database anew with only what is still in it. The checkpoint then moves that into the main
 * file and cuts the log down to nothing. Zeros in place of deleted rows (`secure_delete`) and an empty log do
 * not replace the VACUUM: when SQLite moves rows from one page to another, it can leave a copy of them in the
 * unused part of a page, where it stays until something else happens to be written there.
 *
 * The whole database is rewritten, so this takes longer the more meals there are. Neither statement can run
 * inside a transaction, or while a query on the same connection is half read.
 */
export async function eraseDeleted(database: SqlDatabase): Promise<void> {
  await database.run('VACUUM');
  const [log] = await database.all<{ busy: number }>('PRAGMA wal_checkpoint(TRUNCATE)');
  // Someone else is reading the database, so the log could not be emptied and still holds the old pages.
  if (log?.busy) throw new Error('What was deleted is still in the log of the database');
}
