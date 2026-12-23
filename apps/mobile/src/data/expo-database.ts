import * as SQLite from 'expo-sqlite';
import { migrate, type SqlDatabase } from './sql-database';

export async function openAppDatabase(): Promise<SqlDatabase> {
  const connection = await SQLite.openDatabaseAsync('platewise.db');
  await connection.execAsync('PRAGMA journal_mode = WAL');
  const database: SqlDatabase = {
    run: async (sql, params = []) => {
      await connection.runAsync(sql, params);
    },
    all: (sql, params = []) => connection.getAllAsync(sql, params),
  };
  await migrate(database);
  return database;
}
