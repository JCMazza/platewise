import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import * as React from 'react';
import { AppState } from 'react-native';
import type { TestInstance } from 'test-renderer';
import type { DiaryMeal } from '@/data/meal-repository';
import { DEFAULT_SETTINGS, type Settings } from '@/data/settings-repository';
import { AppNavigator } from '@/navigation/app-navigator';
import { ServicesProvider } from '@/services/app-services';
import { deferred, testServices } from './fakes';

/*
 * Whole-app tests: the real routes, screens and SQL, with fakes only at the edges of the phone.
 *
 * Three things keep such a test independent of the tests around it:
 *
 * 1. The app runs on a fake clock, which expo-router installs when it renders. `findBy…` and
 *    `waitFor` move that clock, a plain `await` does not. So wait for what the screen shows, and
 *    read the database after that.
 * 2. Give `waitFor` a callback that answers at once, never an async one. With an async callback it
 *    can return while it is still inside React's `act()`. The test then ends in the middle of an
 *    update, and the tests after it in the file fail or pass by chance. Awaiting every press and
 *    every `act()` matters for the same reason.
 * 3. End settled: after saving, wait until the check screen is gone and the diary shows the meal.
 *    Nothing may still be on its way when the test returns.
 */

// A test that walks through several screens takes seconds, and many times longer while the
// machine is busy with other work. A file can still set its own limit after its imports.
jest.setTimeout(60_000);

const APP_DIR = path.resolve(__dirname, '../../src/app');
// The tests put their own layout in the place of this one, and it is the only route that does
// something the moment it is loaded.
const ROOT_LAYOUT = path.join(APP_DIR, '_layout.tsx');

/**
 * expo-router loads a route when it is first shown, which is in the middle of the first test of
 * a file. On a machine that has not run the tests before, such as a CI machine, every screen is
 * compiled at that moment, and that alone took the test close to its time limit, or past it.
 * Loading the routes here does the same work before the first test starts, where no limit runs.
 */
function loadRoutes(folder: string) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      loadRoutes(file);
    } else if (/\.tsx?$/.test(entry.name) && file !== ROOT_LAYOUT) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- which routes there are is only known when the tests run
      require(file);
    }
  }
}
loadRoutes(APP_DIR);

/** Noon on the clock of the phone, this many days from now. */
function noonIn(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(12, 0, 0, 0);
  return date;
}

/**
 * When every test opens the app: at noon of the day on which the tests run. A test moves the clock on, by hours or only by
 * the moments it waits, and close to midnight that would take it into the next day. It is worked out once, so a test file that
 * midnight passes over stays on the day it began on.
 */
const NOON = noonIn(0);

export const ADULT: Partial<Settings> = { ageGate: 'adult' };
export const CONSENTED: Partial<Settings> = { ...ADULT, aiConsent: { version: 1, at: '2026-12-23T00:00:00.000Z' } };

type Fixture = Awaited<ReturnType<typeof testServices>>;

async function launch(fixture: Fixture, initialUrl: string) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false, gcTime: Infinity } } });
  await client.prefetchQuery({ queryKey: ['settings'], queryFn: () => fixture.settings.load() });
  const Root = () => (
    <QueryClientProvider client={client}>
      <ServicesProvider services={fixture.services}>
        <React.Suspense fallback={null}>
          <AppNavigator />
        </React.Suspense>
      </ServicesProvider>
    </QueryClientProvider>
  );
  await renderRouter({ appDir: 'src/app', overrides: { _layout: Root } }, { initialUrl });
}

/**
 * Renders the whole app on its real routes and screens. The database is a real SQLite in memory;
 * only the edges of the phone (camera files, network) are fakes.
 */
export async function openApp(settings: Partial<Settings> = CONSENTED, initialUrl = '/', diary: DiaryMeal[] = []) {
  jest.useFakeTimers({ now: NOON });
  const fixture = await testServices();
  for (const entry of diary) await fixture.meals.save(entry);
  await fixture.settings.save({ ...DEFAULT_SETTINGS, ...settings });
  await launch(fixture, initialUrl);
  return fixture;
}

/**
 * Closes the app and opens it again on the same phone. The diary, the settings and a meal that was
 * not saved are still there; everything that only lived in memory is gone.
 */
export async function reopenApp(previous: Fixture, initialUrl = '/') {
  await screen.unmount();
  const fixture = await testServices({ database: previous.database });
  await launch(fixture, initialUrl);
  return fixture;
}

/** Presses the first button with this name. The tab bar repeats “Log food” on every tab. */
export async function press(name: string | RegExp) {
  const [first] = await screen.findAllByRole('button', { name });
  await fireEvent.press(first!);
}

/** Quick taps on a phone that is busy: all of them reach the app before it has drawn what the first one changes. */
export async function pressAtOnce(...names: (string | RegExp)[]) {
  const buttons = await Promise.all(names.map((name) => screen.findByRole('button', { name })));
  await act(async () => {
    for (const button of buttons) button.props.onClick({ nativeEvent: {} });
  });
}

export const pressTwiceAtOnce = (name: string | RegExp) => pressAtOnce(name, name);

/** Switches to one of the three tabs. */
export async function openTab(name: 'Diary' | 'Trends' | 'Settings') {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

/** Types into the field with this label, in place of what it holds. */
export async function type(label: string | RegExp, text: string) {
  await fireEvent.changeText(await screen.findByLabelText(label), text);
}

/** Picks one option of a group in which only one can be picked, for example the meal or the period. */
export async function choose(name: string | RegExp) {
  await fireEvent.press(await screen.findByRole('radio', { name }));
}

/** The way back that every phone has: the arrow in the header, the back gesture or the back button. */
export async function goBack() {
  await act(async () => router.back());
}

/** Waits until the screen on top no longer has a button with this name, for example after saving. */
export async function waitUntilGone(name: string | RegExp) {
  await waitFor(() => expect(screen.queryByRole('button', { name })).toBeNull());
}

/** Whether something moves with the page when that is scrolled. What does not, stays in view below it. */
export function scrollsWithThePage(element: TestInstance): boolean {
  for (let node = element.parent; node; node = node.parent) {
    if (node.type === 'RCTScrollView') return true;
  }
  return false;
}

/**
 * Lets a moment pass on the fake clock. Only for a change that shows nowhere on the screen, such
 * as a setting that reaches the screens below the one on top. Everything else has a `findBy…`.
 */
export async function aMomentPasses() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(100);
  });
}

/**
 * Holds one kind of statement back on its way to the database, until the test lets it through or lets it
 * fail. To delete a meal the app sends a DELETE, which takes it out of the diary, and after that a
 * VACUUM, which takes its words out of the file of the database as well.
 */
export function hold({ database }: Fixture, kind: 'INSERT' | 'DELETE' | 'VACUUM') {
  const waiting = deferred<void>();
  const run = database.run;
  const spy = jest.spyOn(database, 'run').mockImplementation(async (sql, params) => {
    if (sql.startsWith(kind)) await waiting.promise;
    await run(sql, params);
  });
  return {
    letThrough: () => act(async () => waiting.resolve()),
    letFail: () => {
      // Only this once: the next attempt finds the database as it should be.
      spy.mockRestore();
      return act(async () => waiting.reject(new Error('database or disk is full')));
    },
  };
}

/** What the phone tells the app when it goes out of sight and when it is opened again. */
async function tellApp(state: 'active' | 'background') {
  await act(async () => {
    for (const [event, listener] of jest.mocked(AppState.addEventListener).mock.calls) if (event === 'change') listener(state);
  });
}

/** Midnight passes on the phone's clock, and the app is looked at again the day after. */
export async function theNextDayBegins() {
  jest.setSystemTime(noonIn(1));
  await tellApp('active');
}

/** Somebody does something else with the phone for this long and then opens the app again. It has stayed in memory. */
export async function comeBackAfter(minutes: number) {
  await tellApp('background');
  jest.setSystemTime(Date.now() + minutes * 60_000);
  await tellApp('active');
}

let zoneOfThePhone: jest.SpyInstance | undefined;

/**
 * The phone is carried to another time zone while the app stays in memory, and the app is then opened again. On the phone
 * only `Intl` hears of that: `getHours` and its like go on with the time zone the app was started in, as they do here.
 */
export async function flyTo(timeZone: string) {
  const { DateTimeFormat } = Intl;
  zoneOfThePhone = jest.spyOn(Intl, 'DateTimeFormat').mockImplementation((locales, options) => new DateTimeFormat(locales, { timeZone, ...options }));
  await comeBackAfter(0);
}
afterEach(() => zoneOfThePhone?.mockRestore());

// Every test opens the app anew, so nothing of an earlier app is left waiting for this one to come to the front.
beforeEach(() => jest.mocked(AppState.addEventListener).mockClear());

/** Where React keeps the updates that wait inside `act()`. It has no public way to ask for them. */
const reactInternals = (React as unknown as Record<string, { actQueue?: unknown[] | null } | undefined>)
  .__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
let hasReportedOpenAct = false;

// Runs after the testing library has taken the screens away, because that hook was registered
// first. Timers of the app that are still waiting on the fake clock go with it, and the next
// test starts on a real clock again, whichever test that is.
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
  // Said once, by the test that caused it: the tests after it fail or pass by chance.
  if (reactInternals?.actQueue && !hasReportedOpenAct) {
    hasReportedOpenAct = true;
    throw new Error(
      'This test returned while React was still inside act(). Await every press and every act(), and give waitFor a callback ' +
        'that is not async: see the notes at the top of support/open-app.tsx. The tests after this one in the file cannot be trusted.',
    );
  }
});
