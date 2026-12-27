import { addDays, toDay } from '@platewise/core';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isDamaged, openAppDatabase, setDamagedDiaryAside } from '@/data/expo-database';
import type { DiaryMeal } from '@/data/meal-repository';
import { DEFAULT_SETTINGS } from '@/data/settings-repository';
import { formatDay } from '@/ui/format';
import { palettes } from '@/ui/theme';
import { food, meal, testServices } from './support/fakes';
import { aMomentPasses, openTab, press, type } from './support/open-app';

// The file of the diary can be damaged, for example on a phone that goes off in the middle of writing. “Try again” then only
// reads the same file again. So the error screen offers a new diary as well, and the damaged file is kept. These tests start
// the app the way the phone does, with its own root layout and its own services, on real files that really are damaged.

const mockPhone = {
  /** The app's folder. */
  folder: '',
  /** The connections that are open, by the path of the file. */
  open: new Map<string, { connection: DatabaseSync; users: number }>(),
  /** What fails: a part of the step, and what the phone says then. */
  failing: new Map<string, string>(),
  /** What the phone has to finish before it moves a folder. */
  beforeMove: async () => {},
};

function mockStep(step: string) {
  for (const [part, words] of mockPhone.failing) if (step.includes(part)) throw new Error(words);
}

/**
 * `expo-sqlite` is a stand-in on Node's driver. Like the real one it hands out the connection to a file again for as long as
 * that is open, and closes it only when everyone who got it has closed it. Its errors have the words of the real one too: the
 * code of SQLite comes first when a statement fails, and is left out when `execAsync` does.
 */
jest.mock('expo-sqlite', () => {
  const sqlite = jest.requireActual<typeof import('node:sqlite')>('node:sqlite');
  const fs = jest.requireActual<typeof import('node:fs')>('node:fs');
  const path = jest.requireActual<typeof import('node:path')>('node:path');
  const withCode = <Result,>(work: () => Result): Result => {
    try {
      return work();
    } catch (error) {
      const { errcode, message } = error as Error & { errcode?: number };
      throw new Error(`Error code ${errcode}: ${message}`);
    }
  };
  return {
    openDatabaseAsync: async (name: string) => {
      const file = path.join(mockPhone.folder, 'SQLite', name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const shared = mockPhone.open.get(file) ?? { connection: new sqlite.DatabaseSync(file), users: 0 };
      shared.users += 1;
      mockPhone.open.set(file, shared);
      const { connection } = shared;
      return {
        execAsync: async (sql: string) => {
          mockStep(sql);
          connection.exec(sql);
        },
        runAsync: async (sql: string, params: (string | number | null)[]) => {
          mockStep(sql);
          withCode(() => connection.prepare(sql).run(...params));
        },
        getAllAsync: async (sql: string, params: (string | number | null)[]) => {
          mockStep(sql);
          return withCode(() => connection.prepare(sql).all(...params));
        },
        closeAsync: async () => {
          mockStep('close');
          shared.users -= 1;
          if (shared.users > 0) return;
          connection.close();
          mockPhone.open.delete(file);
        },
      };
    },
  };
});

/** What the app uses of `expo-file-system`, on Node's files. As on the phone, a folder that is moved to one that exists goes inside it. */
jest.mock('expo-file-system', () => {
  const fs = jest.requireActual<typeof import('node:fs')>('node:fs');
  const path = jest.requireActual<typeof import('node:path')>('node:path');
  class Entry {
    readonly uri: string;
    constructor(...parts: (string | Entry)[]) {
      this.uri = path.join(...parts.map((part) => (typeof part === 'string' ? part : part.uri)));
    }
    get exists() {
      return fs.existsSync(this.uri);
    }
    delete() {
      fs.rmSync(this.uri, { recursive: true });
    }
  }
  class Directory extends Entry {
    create({ idempotent = false } = {}) {
      if (!idempotent || !this.exists) fs.mkdirSync(this.uri);
    }
    list() {
      return fs.readdirSync(this.uri).map((name) => new Entry(this, name));
    }
    async move(to: Directory) {
      mockStep('move');
      await mockPhone.beforeMove();
      fs.renameSync(this.uri, to.exists ? path.join(to.uri, path.basename(this.uri)) : to.uri);
    }
  }
  const Paths = {
    get document() {
      return new Directory(mockPhone.folder);
    },
    get cache() {
      return new Directory(mockPhone.folder, 'cache');
    },
  };
  return { Directory, File: Entry, Paths };
});

const NOON = new Date('2026-12-27T12:00:00.000Z');
const ADDRESS = 'https://api.test';
const TRY_AGAIN = 'Try again';
const NEW_DIARY = 'Start a new diary';
const QUESTION = 'Start a new diary?';
const NOT_STARTED = 'No new diary was started';
const WELCOME = 'How old are you?';
const SOUP = /^Lentil soup/;

const onPhone = (...names: string[]) => join(mockPhone.folder, ...names);
const inDatabase = (name = 'platewise.db') => onPhone('SQLite', name);
const picture = () => onPhone('meal-photos', 'soup.jpg');
const namesIn = (folder: string) => (existsSync(folder) ? readdirSync(folder).sort() : []);
/** The damaged diaries that were kept: the names of their folders, which say when. */
const keptDiaries = () => namesIn(onPhone('damaged-diaries'));
const inKept = (index: number, name = 'platewise.db') => onPhone('damaged-diaries', keptDiaries()[index]!, name);

let consoleError: jest.SpyInstance;
let consoleWarn: jest.SpyInstance;
beforeEach(() => {
  mockPhone.folder = mkdtempSync(join(tmpdir(), 'platewise-damaged-database-'));
  mkdirSync(onPhone('cache'));
  process.env.EXPO_PUBLIC_API_URL = ADDRESS;
  jest.useFakeTimers({ now: NOON });
  // Every failure here is written down, by React and by the app. The router writes that the welcome screen keeps the tabs closed.
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(async () => {
  consoleError.mockRestore();
  consoleWarn.mockRestore();
  delete process.env.EXPO_PUBLIC_API_URL;
  mockPhone.failing.clear();
  mockPhone.beforeMove = async () => {};
  // Closes what the app of this test has open, once it is done with it. That the files move as well makes no difference here.
  await setDamagedDiaryAside().catch(() => undefined);
  rmSync(mockPhone.folder, { recursive: true, force: true, maxRetries: 3 });
});

/** What the app leaves on the phone when it is closed: the diary of an adult, with a meal of today and its picture. */
async function leaveDiary(earlier: DiaryMeal[] = []) {
  const { database, meals, settings } = await testServices();
  await settings.save({ ...DEFAULT_SETTINGS, ageGate: 'adult' });
  for (const one of earlier) await meals.save(one);
  await meals.save(meal('soup', { day: toDay(NOON), title: 'Lentil soup', items: [food('lentils', 'Lentils')], photo: 'soup.jpg' }));
  for (const folder of ['SQLite', 'meal-photos']) mkdirSync(onPhone(folder), { recursive: true });
  await database.run('VACUUM INTO ?', [inDatabase()]);
  writeFileSync(picture(), 'a picture of soup');
}

type Damage = [place: string, words: string, write: (bytes: Buffer) => void];
const AT_THE_START: Damage = ['at its start', 'file is not a database', (bytes) => bytes.fill('x', 0, 100)];
const onPageWith = (words: string) => (bytes: Buffer) => {
  const page = Math.floor(bytes.indexOf(words) / 4096) * 4096;
  bytes.fill('x', page, page + 4096);
};
/** Where a file is damaged, and what SQLite says about it. */
const DAMAGES: Damage[] = [
  AT_THE_START,
  [
    'in the list of its tables',
    'malformed database schema',
    (bytes) => {
      const at = bytes.indexOf('CREATE TABLE meals');
      bytes.fill('x', at, at + 12);
    },
  ],
  // These two open. Only the first look at the settings, or at the meals of the day, comes to the page they are on.
  ['where the settings are', 'Error code 11: database disk image is malformed', onPageWith('"ageGate"')],
  ['where the meals are', 'Error code 11: database disk image is malformed', onPageWith('Lentil soup')],
];

function damageDiary([, , write] = AT_THE_START) {
  const bytes = readFileSync(inDatabase());
  write(bytes);
  writeFileSync(inDatabase(), bytes);
}

async function leaveDamagedDiary(damage = AT_THE_START) {
  await leaveDiary();
  damageDiary(damage);
}

/** With the root layout of the app itself. The tests of the screens put one of their own in its place. */
const startApp = () => renderRouter({ appDir: 'src/app', overrides: {} }, { initialUrl: '/' });

const buttons = () => screen.getAllByRole('button').map((button) => button.props.accessibilityLabel as string);

/** The answer that starts a new diary. It has the same words as the button that asks, and comes after it. */
async function findYes() {
  await screen.findByText(QUESTION);
  return screen.getAllByRole('button', { name: NEW_DIARY }).at(-1)!;
}

async function startNewDiary() {
  await press(NEW_DIARY);
  await fireEvent.press(await findYes());
}

async function sayAge() {
  await type(WELCOME, '34');
  await press('Continue');
  await screen.findByText('Nothing logged yet');
}

describe('a diary with a damaged file', () => {
  it.each(DAMAGES)('can be left for a new one when the file is damaged %s', async (...damage) => {
    await leaveDamagedDiary(damage);
    await startApp();
    expect(await screen.findByText('Something went wrong')).toBeOnTheScreen();
    expect(screen.getByText(new RegExp(`^Your diary is still on this phone\\. ${damage[1]}`))).toBeOnTheScreen();
    // To try again comes first and stands out. The new diary is there for somebody who has done that in vain.
    expect(buttons()).toEqual([TRY_AGAIN, NEW_DIARY]);
    expect(screen.getByRole('button', { name: TRY_AGAIN })).toHaveStyle({ backgroundColor: palettes.light.primary });
    expect(screen.getByRole('button', { name: NEW_DIARY })).toHaveStyle({ backgroundColor: 'transparent' });

    // Damage that shows late leaves the file open each time. Every one of these has to be closed before the file makes way.
    await press(TRY_AGAIN);
    expect(await screen.findByText('Something went wrong')).toBeOnTheScreen();

    const bytes = readFileSync(inDatabase());
    await startNewDiary();
    // The app starts again by itself, and as it does the first time.
    expect(await screen.findByLabelText(WELCOME)).toBeOnTheScreen();
    expect(screen.queryByText('Something went wrong')).toBeNull();

    // What is entered now is stored in a new file. The damaged one is as it was, in a folder that says when it was put there.
    await sayAge();
    expect(existsSync(inDatabase())).toBe(true);
    expect(keptDiaries()).toEqual([expect.stringMatching(/^2026-12-27T12-0\d-\d\d-\d{3}Z$/)]);
    expect(readFileSync(inKept(0)).equals(bytes)).toBe(true);
    expect(existsSync(picture())).toBe(true);
  });

  it('is left alone until somebody was told what a new one means, and said yes', async () => {
    await leaveDamagedDiary();
    const bytes = readFileSync(inDatabase());
    await startApp();
    await press(NEW_DIARY);
    expect(await screen.findByText(QUESTION)).toBeOnTheScreen();
    expect(screen.getByText(/meals, target and settings .* will not be in the new diary\. The damaged file stays on this phone\.$/)).toBeOnTheScreen();

    await press('Cancel');
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(buttons()).toEqual([TRY_AGAIN, NEW_DIARY]);
    expect(readFileSync(inDatabase()).equals(bytes)).toBe(true);
    expect(keptDiaries()).toEqual([]);
  });

  it('stays in use for the days that can be read', async () => {
    // The meals of thirty days fill several pages. Only the one with the stew is damaged. It is from a few days ago, and the
    // diary reads the whole week at every start, for the dots under its days.
    const today = toDay(NOON);
    const stewDay = addDays(today, -5);
    const items = ['Beans', 'Rice', 'Corn', 'Beef'].map((name) => food(name));
    const earlier = Array.from({ length: 29 }, (_, index) => addDays(today, index - 29)).map((day) =>
      meal(`earlier-${day}`, { day, title: day === stewDay ? 'Old stew' : 'Chili', items }),
    );
    await leaveDiary(earlier);
    damageDiary(['where an old meal is', '', onPageWith('Old stew')]);
    await startApp();
    await screen.findByRole('button', { name: SOUP });
    // The week is read a little later than the day.
    await aMomentPasses();
    expect(screen.getByRole('button', { name: SOUP })).toBeOnTheScreen();

    // The day of the stew would look like one without meals. From there, too, one way leads back and one to a new diary.
    const lookAtThatDay = async () => {
      await press(new RegExp(`^${formatDay(stewDay, today)}`));
      expect(await screen.findByText('Something went wrong')).toBeOnTheScreen();
    };
    await lookAtThatDay();
    await press(TRY_AGAIN);
    expect(await screen.findByRole('button', { name: SOUP })).toBeOnTheScreen();
    await lookAtThatDay();
    await startNewDiary();
    expect(await screen.findByLabelText(WELCOME)).toBeOnTheScreen();
  });

  it('is closed when it cannot be opened, so that “Try again” looks at the file anew', async () => {
    await leaveDamagedDiary();
    await startApp();
    await screen.findByText('Something went wrong');
    // Another file in its place, and not only other bytes. A connection that is still open would go on with the damaged one.
    rmSync(onPhone('SQLite'), { recursive: true });
    await leaveDiary();
    await press(TRY_AGAIN);
    expect(await screen.findByRole('button', { name: SOUP })).toBeOnTheScreen();
  });

  it('is kept together with the log beside it', async () => {
    await leaveDiary();
    // The app was closed before SQLite had moved the last change from the log into the file. Usually it does so when the file is
    // closed the next time. It cannot do it here, because a damaged file does not tell that its pages have an unusual size.
    const connection = new DatabaseSync(inDatabase());
    connection.exec("PRAGMA page_size = 1024; VACUUM; PRAGMA journal_mode = WAL; UPDATE meals SET title = 'Tomato soup'");
    const left = ['platewise.db', 'platewise.db-wal'].map((name) => ({ name, bytes: readFileSync(inDatabase(name)) }));
    connection.close();
    for (const { name, bytes } of left) writeFileSync(inDatabase(name), bytes);
    damageDiary();
    const damaged = readFileSync(inDatabase());

    await startApp();
    await startNewDiary();
    expect(await screen.findByLabelText(WELCOME)).toBeOnTheScreen();
    expect(namesIn(onPhone('damaged-diaries', keptDiaries()[0]!))).toEqual(['platewise.db', 'platewise.db-shm', 'platewise.db-wal']);
    expect(readFileSync(inKept(0)).equals(damaged)).toBe(true);
    expect(readFileSync(inKept(0, 'platewise.db-wal')).includes('Tomato soup')).toBe(true);
  });

  it('is moved once when somebody taps twice', async () => {
    await leaveDamagedDiary();
    let finish = () => {};
    const beforeMove = jest.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    mockPhone.beforeMove = beforeMove;
    await startApp();
    await press(NEW_DIARY);
    const yes = await findYes();
    // On a phone that is busy both taps reach the app before it has drawn what the first one changes.
    await act(async () => {
      yes.props.onClick({ nativeEvent: {} });
      yes.props.onClick({ nativeEvent: {} });
    });
    // To try again now would open the file that is just being moved.
    for (const name of [TRY_AGAIN, NEW_DIARY]) expect(screen.getByRole('button', { name })).toBeDisabled();

    await act(async () => finish());
    expect(await screen.findByLabelText(WELCOME)).toBeOnTheScreen();
    expect(beforeMove).toHaveBeenCalledTimes(1);
    expect(keptDiaries()).toHaveLength(1);
  });

  it.each([
    ['moved', 'move'],
    ['closed', 'close'],
  ])('stays where it is when it cannot be %s, and the app says so', async (_, step) => {
    await leaveDamagedDiary();
    const bytes = readFileSync(inDatabase());
    mockPhone.failing.set(step, 'The phone says no');
    await startApp();
    // The screen is about what went wrong first, also when the file could not be closed after that.
    expect(await screen.findByText(/file is not a database$/)).toBeOnTheScreen();
    await startNewDiary();
    expect(await screen.findByText(NOT_STARTED)).toBeOnTheScreen();
    expect(screen.queryByLabelText(WELCOME)).toBeNull();
    expect(readFileSync(inDatabase()).equals(bytes)).toBe(true);
    expect(keptDiaries()).toEqual([]);

    // Nothing stands in the way of another attempt.
    mockPhone.failing.clear();
    await press('OK');
    await startNewDiary();
    expect(await screen.findByLabelText(WELCOME)).toBeOnTheScreen();
    expect(readFileSync(inKept(0)).equals(bytes)).toBe(true);
  });

  it('does not take the place of one that was kept before', async () => {
    const damaged: Buffer[] = [];
    for (const minutes of [0, 5]) {
      jest.setSystemTime(NOON.getTime() + minutes * 60_000);
      await leaveDamagedDiary();
      damaged.push(readFileSync(inDatabase()));
      await expect(openAppDatabase()).rejects.toThrow('file is not a database');
      await setDamagedDiaryAside();
    }
    expect(keptDiaries()).toEqual(['2026-12-27T12-00-00-000Z', '2026-12-27T12-05-00-000Z']);
    for (const [index, bytes] of damaged.entries()) expect(readFileSync(inKept(index)).equals(bytes)).toBe(true);
  });

  it('is gone with its pictures once everything is deleted', async () => {
    await leaveDamagedDiary();
    await startApp();
    await startNewDiary();
    await sayAge();
    expect(namesIn(mockPhone.folder)).toEqual(['SQLite', 'cache', 'damaged-diaries', 'meal-photos']);

    await openTab('Settings');
    await press(/^Delete all my data/);
    await press('Delete everything');
    expect(await screen.findByLabelText(WELCOME)).toBeOnTheScreen();
    expect(namesIn(mockPhone.folder)).toEqual(['SQLite', 'cache']);
  });
});

describe('another failure', () => {
  it.each([
    ['the phone is full', () => mockPhone.failing.set('journal_mode', 'database or disk is full')],
    ['the settings cannot be read', () => mockPhone.failing.set("key = 'app'", 'Error code 10: disk I/O error')],
    ['the app was built without the address of its server', () => delete process.env.EXPO_PUBLIC_API_URL],
  ])('offers no new diary, which would not help, and “Try again” works when it is over: %s', async (_, fail) => {
    await leaveDiary();
    fail();
    await startApp();
    expect(await screen.findByText(/^Your diary is still on this phone\. /)).toBeOnTheScreen();
    expect(buttons()).toEqual([TRY_AGAIN]);

    mockPhone.failing.clear();
    process.env.EXPO_PUBLIC_API_URL = ADDRESS;
    await press(TRY_AGAIN);
    expect(await screen.findByRole('button', { name: SOUP })).toBeOnTheScreen();
  });
});

describe('what expo-sqlite says', () => {
  it.each([
    'file is not a database',
    'Error code 26: file is not a database',
    'database disk image is malformed',
    'Error code 11: database disk image is malformed',
    'malformed database schema (meals) - near "xxx": syntax error',
    // An iPhone can put the function that failed in front of it.
    'Calling the ‘execAsync’ function has failed\n→ Caused by: file is not a database',
  ])('is about a damaged file: %j', (words) => {
    expect(isDamaged(new Error(words))).toBe(true);
  });

  it.each([
    'database or disk is full',
    'Error code 13: database or disk is full',
    'Error code 10: disk I/O error',
    'Error code 1: no such table: meals',
    'Could not open database platewise.db',
    'Access to closed resource',
  ])('is about something else: %j', (words) => {
    expect(isDamaged(new Error(words))).toBe(false);
  });
});
