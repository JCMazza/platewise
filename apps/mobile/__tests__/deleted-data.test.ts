import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { deleteEverything, deleteMeal } from '@/data/deleting';
import { openAppDatabase } from '@/data/expo-database';
import type { DiaryMeal } from '@/data/meal-repository';
import { DEFAULT_SETTINGS } from '@/data/settings-repository';
import type { SqlDatabase, SqlValue } from '@/data/sql-database';
import { food, meal, testServices } from './support/fakes';

// What the app deletes has to be gone from the files of its database, not only from its tables: whoever
// can read those files, or a backup of an iPhone, must not find a deleted meal or the body details in them.
// So these tests open the database the way the app does, on real files, and search the files for words.

/**
 * `expo-sqlite` is a stand-in on Node's driver: the same SQL on the same engine, in a folder of this test.
 * Like the real one it reads a query in two steps, the first row and then the rest, and other work can
 * reach the connection in between. It does not wait for the disk, which changes nothing in what is written.
 */
const mockDisk = { folder: '', isFull: false, connections: [] as { close(): void }[] };
const folders: string[] = [];

jest.mock('expo-sqlite', () => {
  const sqlite = jest.requireActual<typeof import('node:sqlite')>('node:sqlite');
  const path = jest.requireActual<typeof import('node:path')>('node:path');
  const nextStep = () => new Promise<void>((resolve) => setImmediate(resolve));
  return {
    openDatabaseAsync: async (name: string) => {
      const connection = new sqlite.DatabaseSync(path.join(mockDisk.folder, name));
      connection.exec('PRAGMA synchronous = OFF');
      mockDisk.connections.push(connection);
      return {
        execAsync: async (sql: string) => connection.exec(sql),
        runAsync: async (sql: string, params: (string | number | null)[]) => {
          connection.prepare(sql).run(...params);
        },
        getAllAsync: async (sql: string, params: (string | number | null)[]) => {
          if (mockDisk.isFull && sql.includes('checkpoint')) throw new Error('database or disk is full');
          const rows = connection.prepare(sql).iterate(...params);
          const first = rows.next();
          await nextStep();
          return first.done ? [] : [first.value, ...rows];
        },
      };
    },
  };
});

function newFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'platewise-deleted-data-'));
  folders.push(folder);
  return folder;
}

beforeEach(() => {
  mockDisk.folder = newFolder();
  mockDisk.isFull = false;
});

/** Closes the database as it should be. SQLite then folds the log into the database file. A phone never does this. */
function closeDatabase() {
  for (const connection of mockDisk.connections.splice(0)) connection.close();
}

afterEach(() => {
  closeDatabase();
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
});

/**
 * Ends the app at the moment it sends this statement, as the phone does when somebody swipes it away: the
 * database is not closed. The next `openDiary` starts on the files as they were right then.
 */
function endAppAt(database: SqlDatabase, statement: string) {
  const { run, all } = database;
  const mayEnd = (sql: string) => {
    if (!sql.startsWith(statement)) return;
    const left = newFolder();
    // The index of the log is not worth keeping: SQLite makes it anew.
    for (const name of ['platewise.db', 'platewise.db-wal']) copyFileSync(join(mockDisk.folder, name), join(left, name));
    mockDisk.folder = left;
    throw new Error('The app has ended');
  };
  database.run = async (sql, params) => {
    mayEnd(sql);
    await run(sql, params);
  };
  database.all = async <Row,>(sql: string, params?: SqlValue[]) => {
    mayEnd(sql);
    return all<Row>(sql, params);
  };
}

async function openDiary() {
  const database = await openAppDatabase();
  const { services } = await testServices({ database });
  return { ...services, database };
}

/** The files that still hold this word: the database, its log or the index of the log. None means it is gone. */
function filesHolding(word: string): string[] {
  return readdirSync(mockDisk.folder).filter((name) => readFileSync(join(mockDisk.folder, name)).includes(word));
}

/** A meal in which every text is a made-up word of its own, so that a search finds this meal and no other. */
function marked(no: number, foods = 2, day = '2026-12-23'): DiaryMeal {
  return meal(`Qzid${no}q`, {
    day,
    title: `Qztitle${no}q`,
    photo: `Qzphoto${no}q.jpg`,
    items: Array.from({ length: foods }, (_, index) => food(`Qzitem${no}q${index}`, `Qzfood${no}q${index}`)),
  });
}
const wordsOf = (no: number) => [`Qzid${no}q`, `Qztitle${no}q`, `Qzphoto${no}q`, `Qzitem${no}q`, `Qzfood${no}q`];
const idOf = (no: number) => marked(no).id;

const BODY = { age: 47, sex: 'female', heightCm: 171.5, weightKg: 83.25, activity: 'light', goal: 'lose' } as const;
const TARGET = { kcal: 1873, protein: 101, carbs: 203, fat: 62, fiber: 26, origin: 'calculated' } as const;

/**
 * Made-up histories of a diary: 200 times a meal is added, corrected or deleted. After each of these three,
 * zeros in place of deleted rows and an empty log still leave the title and the foods of a deleted meal in
 * the database file. They are in the unused part of a page, where SQLite left a copy when it moved rows.
 */
const HISTORIES = [2, 12, 13];
const STEPS = 200;

/** Numbers from 0 up to 1 that look random and are the same on every run (mulberry32). */
function sameEveryRun(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

describe('the files of the database', () => {
  it('hold nothing of a deleted meal, and still all of the others', async () => {
    const diary = await openDiary();
    const { meals } = diary;
    for (let no = 0; no < 40; no += 1) await meals.save(marked(no));
    // The search finds what is there. Otherwise finding nothing below would prove nothing.
    for (const word of wordsOf(7)) expect(filesHolding(word)).not.toEqual([]);

    await deleteMeal(diary, { id: idOf(7) });
    for (const word of wordsOf(7)) expect(filesHolding(word)).toEqual([]);
    for (const word of wordsOf(8)) expect(filesHolding(word)).toEqual(['platewise.db']);
    expect(await meals.all()).toHaveLength(39);
  });

  /** A diary of 40 meals, a target and body details, and words that have to be gone from the files afterwards. */
  async function openFullDiary() {
    const diary = await openDiary();
    for (let no = 0; no < 40; no += 1) await diary.meals.save(marked(no));
    // Stored twice, so that an older version of the row is in the files as well.
    await diary.settings.save({ ...DEFAULT_SETTINGS, ageGate: 'adult', profile: { ...BODY, weightKg: 85.75 }, target: TARGET });
    await diary.settings.save({ ...DEFAULT_SETTINGS, ageGate: 'adult', profile: BODY, target: TARGET });
    // A meal that is not saved is kept as well, for the case that the phone closes the app.
    diary.draft.getState().addItem(food('Qzunsaved', 'Qzunsaved'), 'manual');
    await new Promise((resolve) => setTimeout(resolve, 20));
    const words = ['Qzid', 'Qztitle', 'Qzphoto', 'Qzitem', 'Qzfood', 'Qzunsaved', 'weightKg', 'heightCm', '85.75', '83.25', '1873'];
    for (const word of words) expect(filesHolding(word)).not.toEqual([]);
    return { ...diary, words };
  }

  it('hold nothing of the diary and of the body details once everything is deleted', async () => {
    const { words, ...diary } = await openFullDiary();
    const { meals, settings } = diary;
    await deleteEverything(diary);
    for (const word of words) expect(filesHolding(word)).toEqual([]);
    expect(await meals.all()).toEqual([]);
    expect(await settings.load()).toEqual(DEFAULT_SETTINGS);

    // What is left is a database the app starts on again: its tables, and the note of how far it was migrated.
    closeDatabase();
    for (const word of words) expect(filesHolding(word)).toEqual([]);
    const next = await openDiary();
    await next.meals.save(marked(1));
    expect(await next.meals.all()).toHaveLength(1);
    expect(await next.settings.load()).toEqual(DEFAULT_SETTINGS);
  });

  it.each(HISTORIES)('hold nothing of any meal that was deleted in a long history of the diary (%i)', async (seed) => {
    const diary = await openDiary();
    const { meals } = diary;
    const random = sameEveryRun(seed);
    const pick = (count: number) => Math.floor(random() * count);
    const day = () => `2026-${String(1 + pick(12)).padStart(2, '0')}-${String(1 + pick(28)).padStart(2, '0')}`;
    const inDiary: number[] = [];
    const leftBehind: string[] = [];
    for (let step = 0, next = 0; step < STEPS; step += 1) {
      const roll = random();
      if (roll < 0.45 || inDiary.length < 5) {
        inDiary.push(next);
        await meals.save(marked(next++, 1 + pick(3), day()));
      } else if (roll < 0.65) {
        // A correction: the same meal with other foods on another day.
        await meals.save(marked(inDiary[pick(inDiary.length)]!, 1 + pick(3), day()));
      } else {
        const [gone] = inDiary.splice(pick(inDiary.length), 1);
        await deleteMeal(diary, { id: idOf(gone!) });
        leftBehind.push(...wordsOf(gone!).filter((word) => filesHolding(word).length > 0));
      }
    }
    expect(leftBehind).toEqual([]);
    expect(await meals.all()).toHaveLength(inDiary.length);
  });

  it('are cleaned up after a delete that comes while the diary is being read', async () => {
    const diary = await openDiary();
    const { meals } = diary;
    for (let no = 0; no < 3; no += 1) await meals.save(marked(no));
    // SQLite refuses to clean up around a query that is half read, so the delete has to wait its turn.
    const deleting = deleteMeal(diary, { id: idOf(1) });
    const reading = Promise.all(Array.from({ length: 20 }, () => meals.all()));
    await deleting;
    expect(await reading).toHaveLength(20);
    for (const word of wordsOf(1)) expect(filesHolding(word)).toEqual([]);
    expect(await meals.all()).toHaveLength(2);
  });

  it('are not called clean while the log still holds what was deleted', async () => {
    const diary = await openDiary();
    const { meals } = diary;
    for (let no = 0; no < 3; no += 1) await meals.save(marked(no));
    // Somebody else in the middle of reading keeps SQLite from emptying the log. The app has one connection
    // only, so this takes a second one. The delete then has to fail, and to work when it is tried again.
    const other = new DatabaseSync(join(mockDisk.folder, 'platewise.db'));
    mockDisk.connections.push(other);
    other.exec('BEGIN');
    other.prepare('SELECT count(*) FROM meals').get();
    await expect(deleteMeal(diary, { id: idOf(1) })).rejects.toThrow('still in the log');
    expect(filesHolding('Qztitle1q')).not.toEqual([]);

    other.exec('COMMIT');
    await deleteMeal(diary, { id: idOf(1) });
    for (const word of wordsOf(1)) expect(filesHolding(word)).toEqual([]);
  });

  // Cleaning up takes a moment, and the app can be closed in it. What was deleted before that is then still in
  // the log, and nobody will delete it a second time.
  it.each(['VACUUM', 'PRAGMA wal_checkpoint'])('are cleaned up at the next start when the app is closed at the %s', async (statement) => {
    const { words, ...diary } = await openFullDiary();
    endAppAt(diary.database, statement);
    await expect(deleteEverything(diary)).rejects.toThrow('The app has ended');
    expect(filesHolding('Qztitle')).not.toEqual([]);

    const next = await openDiary();
    for (const word of words) expect(filesHolding(word)).toEqual([]);
    expect(await next.meals.all()).toEqual([]);
    expect(await next.settings.load()).toEqual(DEFAULT_SETTINGS);
  });

  it('do not keep the app from starting when they cannot be cleaned up', async () => {
    const { meals } = await openDiary();
    await meals.save(marked(1));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockDisk.isFull = true;
    const next = await openDiary();
    expect(await next.meals.all()).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('can still be read and written after a statement that failed', async () => {
    const { database, meals } = await openDiary();
    // The statements wait for one another. One that fails, for example on a phone that is full, must not hold up the others.
    await expect(database.run('DELETE FROM no_such_table')).rejects.toThrow('no such table');
    await meals.save(marked(1));
    expect(await meals.all()).toHaveLength(1);
  });

  it('belong to a connection that writes zeros over what it deletes', async () => {
    const { database } = await openDiary();
    expect(await database.all('PRAGMA secure_delete')).toEqual([{ secure_delete: 1 }]);
    expect(await database.all('PRAGMA journal_mode')).toEqual([{ journal_mode: 'wal' }]);
  });
});
