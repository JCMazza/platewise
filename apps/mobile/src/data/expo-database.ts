import { Directory, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import { migrate, type SqlDatabase } from './sql-database';

/**
 * What closes each connection that is open. There is one for every start of the app, which “Try again” on the error screen
 * repeats. As long as one of them is open, expo-sqlite hands out the same connection for that path again, even when another
 * file has taken the place of the one it was opened on. So all of them are closed before a damaged file makes way.
 */
const openConnections = new Set<() => Promise<void>>();

export async function openAppDatabase(): Promise<SqlDatabase> {
  const connection = await SQLite.openDatabaseAsync('platewise.db');
  const inTurn = oneAtATime();
  const close = () =>
    inTurn(async () => {
      await connection.closeAsync();
      openConnections.delete(close);
    });
  openConnections.add(close);
  try {
    await connection.execAsync('PRAGMA journal_mode = WAL');
    // With this, SQLite writes zeros over a row that is deleted or replaced, instead of leaving its words in the
    // file as free room. It is a setting of the connection and not of the file, so it is made on every start.
    await connection.execAsync('PRAGMA secure_delete = ON');
    const database: SqlDatabase = {
      run: (sql, params = []) =>
        inTurn(async () => {
          await connection.runAsync(sql, params);
        }),
      all: (sql, params = []) => inTurn(() => connection.getAllAsync(sql, params)),
    };
    await migrate(database);
    await emptyLog(database);
    return database;
  } catch (error) {
    // The next attempt has to look at the file anew. If closing fails as well, what went wrong first is still what counts.
    await close().catch((reason: unknown) => console.warn('The database could not be closed', reason));
    throw error;
  }
}

/**
 * Whether SQLite says that the file itself is damaged: it is malformed (code 11) or not a database at all (code 26). Any other
 * failure, such as a full phone, would meet a new file just the same. expo-sqlite puts the code in front of the words of SQLite
 * when a statement fails, but not when `execAsync` does, which is what opens the database.
 */
export function isDamaged({ message }: Error): boolean {
  return /Error code (?:11|26)\b|database disk image is malformed|malformed database schema|file is not a database/.test(message);
}

/** Where damaged diaries are kept, each in a folder of its own with a name that says when. */
const damagedDiaries = () => new Directory(Paths.document, 'damaged-diaries');

/**
 * Makes way for a new diary, which the next `openAppDatabase` begins. Nothing is deleted, because the damaged one can perhaps be
 * repaired some day. For that its file has to stay together with the log and the index of the log, if SQLite has left them
 * beside it. They have the folder of expo-sqlite to themselves, so it is moved as a whole: all of them go, or none does.
 */
export async function setDamagedDiaryAside(): Promise<void> {
  for (const close of openConnections) await close();
  const kept = damagedDiaries();
  kept.create({ idempotent: true });
  // Not every computer takes a colon in the name of a folder, should this one be copied to one.
  const when = new Date().toISOString().replace(/[:.]/g, '-');
  await new Directory(Paths.document, 'SQLite').move(new Directory(kept, when));
}

export function deleteDamagedDiaries(): void {
  const kept = damagedDiaries();
  if (kept.exists) kept.delete();
}

/**
 * If the app was closed in the middle of a delete, what was deleted is still in the log beside the database,
 * and perhaps nothing will ever be written over it. So every start empties the log. With nothing in it that
 * takes no time. When it fails, on a phone that is full for example, the app has to start all the same.
 */
async function emptyLog(database: SqlDatabase): Promise<void> {
  try {
    await database.all('PRAGMA wal_checkpoint(TRUNCATE)');
  } catch (error) {
    console.warn('The log of the database could not be emptied', error);
  }
}

/**
 * Lets each piece of work finish before the next one starts. expo-sqlite reads a query in several steps, and
 * between two of them another statement can reach the connection. SQLite refuses to clean up after a delete
 * while a query is half read (see `eraseDeleted`), and the delete would fail for no reason of its own.
 */
function oneAtATime() {
  let last: Promise<unknown> = Promise.resolve();
  return <Result>(work: () => Promise<Result>): Promise<Result> => {
    const result = last.then(work);
    // A failure goes to whoever asked for that work. Whatever waits behind it runs all the same.
    last = result.catch(() => undefined);
    return result;
  };
}
