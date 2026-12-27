/** What the tests share about the app: how a journey starts, what its screens say, and the steps several of them take. */

import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach } from 'vitest';
import { Device } from './device';

/** A cold start of a development build fetches its JavaScript from Metro before anything shows. */
export const COLD_START_MS = 120_000;
/** Saving and reading back from the diary takes moments. This is room for a busy computer. */
export const SAVE_MS = 45_000;
/** The demo server answers at once. The app first shrinks a photo, and the camera of an emulator is slow to start. */
export const ANSWER_MS = 60_000;

export const WELCOME_HEADLINE = 'Know what’s on your plate';
export const AGE_QUESTION = 'How old are you?';
export const PRIVACY_LINK = 'Platewise gives estimates, not medical advice. Privacy';
export const ADULTS_ONLY = 'Platewise is made for adults';
export const EMPTY_DIARY = 'Nothing logged yet';
/** The title of the screen every way of logging ends on, before anything is saved. */
export const CHECK_YOUR_MEAL = 'Check your meal';
/** The notice on an answer that came from the demo server and not from an AI model. */
export const SAMPLE_RESULT = 'Sample result';
/** Why a test that looks into the files of the app is skipped. */
export const FILES_ARE_CLOSED = 'Android shows nobody the files of a release build. A development build has this check.';
/** The arrow in the top bar that leaves a screen. Unlike the back key it does not close the keyboard first. */
export const UP = 'Navigate up';

/** The ways to log food, by what the Log food screen calls them. */
export const WAYS = {
  camera: 'Photo or short video, Point the camera at your food',
  importMedia: 'Import a screenshot, photo or video, Delivery orders, menus, recipes and labels work too',
  describe: 'Describe it, “Two eggs on toast with butter”',
  barcode: 'Scan a barcode, Free, always',
  search: 'Search foods, Works offline',
  manual: 'Enter it yourself, Type a name and the values you know',
} as const;

/** Below the AI tiles of the Log food screen for as long as AI analysis has not been allowed. */
export const AI_IS_OFF = 'AI is off until you allow it. You are asked first.';
/** What the consent screen asks. */
export const AI_QUESTION = 'Let AI look at your food?';
/** What Trends says in place of the average while today is the only day with meals. */
export const NO_AVERAGE_YET = 'Your average appears tomorrow. Today is not over yet, so it is not counted.';

/** The rows of the Settings screen, by what a screen reader calls them. */
export const SETTINGS = {
  hideNumbers: 'Hide numbers',
  ai: 'AI analysis',
  deleteAll: 'Delete all my data, Diary, photos, target and settings',
  about: 'How it works, Estimates, sources and support',
} as const;

/** The target row of the Settings screen: "Daily target, 2,000 kcal", or "Daily target, Not set". */
export function targetRow(kcal?: number): string {
  return `Daily target, ${kcal === undefined ? 'Not set' : `${thousands(kcal)} kcal`}`;
}

/** A food from the bundled catalogue (USDA), with the values the catalogue gives it. */
export interface CatalogueFood {
  /** What to type into the search. */
  readonly query: string;
  /** The search result to tap, which names the portion one tap adds. */
  readonly result: string;
  /** How the meal being checked lists it. */
  readonly item: string;
  /** Where the food data comes from, as the meal says below the food. */
  readonly source: string;
  /** How the diary lists a meal of only this food. */
  readonly meal: string;
  readonly kcal: number;
}

export const BANANA: CatalogueFood = {
  query: 'banana',
  result: 'Banana, raw, 1 banana (126 g) · 122 kcal',
  item: 'Banana, raw, 126 g · 122 kcal',
  source: 'USDA: Banana, raw',
  meal: 'Banana, raw, 122 kcal · 1 item',
  kcal: 122,
};

/** A food nobody has heard of, typed in by hand with the calories on its wrapper. */
export interface TypedFood {
  readonly name: string;
  readonly kcal: number;
  readonly item: string;
  readonly meal: string;
}

export const OAT_BAR: TypedFood = {
  name: 'Oat bar',
  kcal: 212,
  item: 'Oat bar, 1 portion · 212 kcal',
  meal: 'Oat bar, 212 kcal · 1 item',
};

function thousands(value: number): string {
  return value.toLocaleString('en-US');
}

/** How the diary sums up a day for a screen reader: "358 kcal, 2 meals", and with a target "358 kcal of about 2,000 kcal, 2 meals". */
export function dayTotal(kcal: number, meals: number, target?: number): string {
  const ofTarget = target === undefined ? '' : ` of about ${thousands(target)} kcal`;
  return `${thousands(kcal)} kcal${ofTarget}, ${meals} ${meals === 1 ? 'meal' : 'meals'}`;
}

/** A day of the week strip on the diary, by what a screen reader calls it: "Yesterday, Wed, Dec 23, nothing logged". */
export function stripDay(day: 'Today' | 'Yesterday', { hasEntries }: { hasEntries: boolean }): RegExp {
  return new RegExp(`^${day}, [A-Z][a-z]{2}, [A-Z][a-z]{2} \\d{1,2}, ${hasEntries ? 'has entries' : 'nothing logged'}$`);
}

export interface Journey {
  /** The device. It is there from the first test on. */
  readonly device: Device;
  /** Saves a picture of the screen for people to look at, numbered in the order the journey takes them. */
  readonly shot: (what: string) => Promise<string>;
}

/** Removes the pictures an earlier run of this journey left, so that a journey that stops early is not shown to its end by old ones. */
async function removePictures(folder: string, journeyName: string): Promise<void> {
  const ofThisJourney = new RegExp(`^${journeyName}-\\d\\d-.*\\.png$`);
  const files = await readdir(folder).catch(() => []);
  await Promise.all(files.filter((file) => ofThisJourney.test(file)).map((file) => rm(path.join(folder, file), { force: true })));
}

/**
 * Sets a test file up for one journey through the app. Before the first test the app is wiped and
 * started, as after a fresh install, and by default taken past the age question to the empty diary.
 * After the last test the device gets its settings back.
 *
 * The tests of a journey build on each other: each starts on the screen the one before it left.
 * When one fails, the rest could only fail for the same reason, so they are skipped.
 */
export function journey(name: string, { start = 'diary' }: { start?: 'welcome' | 'diary' } = {}): Journey {
  let opened: Device | undefined;
  let shots = 0;
  let broken: string | undefined;

  const device = (): Device => {
    if (!opened) throw new Error('The device is only there once the tests run.');
    return opened;
  };

  beforeAll(async () => {
    const connected = await Device.open();
    opened = connected;
    try {
      await removePictures(connected.config.artifactsDir, name);
      await connected.clearAppData();
      await connected.launch();
      await connected.waitForField(AGE_QUESTION, { timeoutMs: COLD_START_MS });
      if (start === 'diary') await enterAsAdult(connected);
    } catch (error) {
      await connected.close();
      throw error;
    }
    return () => connected.close();
  });

  beforeEach((context) => {
    if (broken) context.skip(`starts where "${broken}" should have ended, and that test failed`);
  });

  afterEach((context) => {
    // A test marked as a known defect of the app is meant to fail, and leaves the app where the next one expects it.
    if (context.task.result?.state === 'fail' && !context.task.fails) broken ??= context.task.name;
  });

  return {
    get device() {
      return device();
    },
    shot: (what) => {
      shots += 1;
      return device().screenshot(`${name}-${String(shots).padStart(2, '0')}-${what}`);
    },
  };
}

/** Answers the age question as an adult and waits for the diary, which is empty on a fresh start. */
export async function enterAsAdult(device: Device, age = 34): Promise<void> {
  await device.fill(AGE_QUESTION, String(age));
  await device.tap('Continue');
  await device.waitFor(EMPTY_DIARY, { timeoutMs: SAVE_MS });
}

/** Opens the screen with every way to log food, from the round button of the tab bar. */
export async function openLogFood(device: Device): Promise<void> {
  // An empty diary has a button of the same name in the middle of the screen. The one of the tab bar comes last.
  await device.tap('Log food', { index: -1 });
  await device.waitFor(WAYS.search);
}

/** Saves the meal that is being checked and waits until the diary lists it. */
export async function addToDiary(device: Device, meal: string): Promise<void> {
  await device.tap('Add to diary');
  await device.waitFor(meal, { timeoutMs: SAVE_MS });
}

/** Logs a food from the catalogue as a meal of its own, without AI: search, pick, check, save. */
export async function logFromSearch(device: Device, food: CatalogueFood = BANANA): Promise<void> {
  await openLogFood(device);
  await device.tap(WAYS.search);
  await device.fill('Search foods', food.query);
  await device.tap(food.result);
  await device.waitFor(food.item);
  await addToDiary(device, food.meal);
}

/** Logs a food by typing its name and calories, without AI: fill in, check, save. */
export async function logByHand(device: Device, food: TypedFood = OAT_BAR): Promise<void> {
  await openLogFood(device);
  await device.tap(WAYS.manual);
  await device.fill('Name', food.name);
  await device.fill('Calories (kcal)', String(food.kcal));
  await device.tap('Add');
  await device.waitFor(food.item);
  await addToDiary(device, food.meal);
}

/** Sets a daily target by typing the number, from the button the diary shows while there is none. */
export async function setTarget(device: Device, kcal: number): Promise<void> {
  await device.tap('Set a target');
  await device.tap('I have a number');
  await device.fill('Calories a day (kcal)', String(kcal));
  await device.tap(`Use ${thousands(kcal)} kcal a day`);
  await device.waitFor(new RegExp(` of about ${thousands(kcal)} kcal, `), { timeoutMs: SAVE_MS });
}
