import * as SQLite from 'expo-sqlite';
import { migrate, type SqlDatabase } from './sql-database';

export async function openAppDatabase(): Promise<SqlDatabase> {
  const connection = await SQLite.openDatabaseAsync('platewise.db');
  await connection.execAsync('PRAGMA journal_mode = WAL');
  // With this, SQLite writes zeros over a row that is deleted or replaced, instead of leaving its words in the
  // file as free room. It is a setting of the connection and not of the file, so it is made on every start.
  await connection.execAsync('PRAGMA secure_delete = ON');
  const inTurn = oneAtATime();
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
