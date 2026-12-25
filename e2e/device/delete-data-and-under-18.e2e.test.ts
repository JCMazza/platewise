import { beforeAll, describe, expect, it } from 'vitest';
import { absent, control, isVisible } from './screen';
import {
  ADULTS_ONLY,
  AGE_QUESTION,
  AI_IS_OFF,
  BANANA,
  COLD_START_MS,
  EMPTY_DIARY,
  FILES_ARE_CLOSED,
  SAVE_MS,
  SETTINGS,
  WAYS,
  WELCOME_HEADLINE,
  dayTotal,
  enterAsAdult,
  journey,
  logFromSearch,
  openLogFood,
  setTarget,
  stripDay,
  targetRow,
} from './support';

// Two ways to end up outside the app, each from a fresh start of its own.

const TARGET = 2000;
/** The name of the one food in the diary. */
const LOGGED = 'Banana, raw';
const DELETE_QUESTION = 'Delete everything?';
const DELETE_WARNING = 'Your diary, photos, target and settings will be removed from this phone. This cannot be undone.';
/** What an empty day says when no meal has ever been logged. With earlier meals it offers to log one of them again. */
const NEVER_LOGGED = 'Take a photo, import a screenshot or short video, scan a barcode, or simply type what you had.';

describe('deleting all my data', () => {
  const app = journey('delete-data');

  // Something of each kind the app keeps: a meal, a target, and the permission for AI analysis.
  beforeAll(async () => {
    const { device } = app;
    await logFromSearch(device);
    await setTarget(device, TARGET);
    await device.tap('Settings');
    await device.tap(SETTINGS.ai);
    await device.tap('Allow AI analysis');
    await device.waitForControl(SETTINGS.ai, { checked: true });
  });

  it('asks first, and keeps everything when the answer is Cancel', async () => {
    const { device, shot } = app;
    const settings = [targetRow(TARGET), control(SETTINGS.ai, { checked: true }), control('Settings', { selected: true })];
    await device.waitForAll(settings);
    await device.tap(SETTINGS.deleteAll);
    await device.waitForAll([DELETE_QUESTION, DELETE_WARNING, 'Delete everything', 'Cancel']);
    await shot('question');

    await device.tap('Cancel');
    await device.waitForAll([...settings, absent(DELETE_QUESTION)]);
    await device.tap('Diary');
    await device.waitForAll([BANANA.meal, dayTotal(BANANA.kcal, 1, TARGET)]);
    // The files of the app hold the meal, unless they cannot be looked at.
    expect(await device.isStored(LOGGED)).not.toBe(false);
  });

  it('removes everything and goes back to the welcome screen', async () => {
    const { device, shot } = app;
    await device.tap('Settings');
    await device.tap(SETTINGS.deleteAll);
    await device.waitFor(DELETE_QUESTION);
    await device.tap('Delete everything');
    await device.waitForAll(
      [WELCOME_HEADLINE, AGE_QUESTION, control('Continue', { enabled: false }), absent(DELETE_QUESTION), absent('Settings'), absent('Diary')],
      { timeoutMs: SAVE_MS },
    );
    expect(await device.fieldText(AGE_QUESTION)).toBe('');
    await shot('welcome-again');
  });

  it('leaves nothing of the diary in the files of the app', async (context) => {
    const { device } = app;
    const isStored = await device.isStored(LOGGED);
    context.skip(isStored === undefined, FILES_ARE_CLOSED);
    expect(isStored).toBe(false);
  });

  it('has forgotten the age too, also after the app was closed and opened again', async () => {
    const { device } = app;
    await device.relaunch();
    await device.waitForAll([WELCOME_HEADLINE, AGE_QUESTION, control('Continue', { enabled: false }), absent(EMPTY_DIARY)], {
      timeoutMs: COLD_START_MS,
    });
  });

  it('starts over with an empty diary, no target and AI analysis off', async () => {
    const { device, shot } = app;
    await enterAsAdult(device);
    await device.waitForAll([
      EMPTY_DIARY,
      NEVER_LOGGED,
      dayTotal(0, 0),
      'Set a target',
      control(stripDay('Today', { hasEntries: false }), { selected: true }),
      absent(BANANA.meal),
    ]);
    await shot('empty-again');

    await device.tap('Trends');
    await device.waitFor('Nothing to show yet');
    await device.tap('Settings');
    await device.waitForAll([targetRow(), control(SETTINGS.hideNumbers, { checked: false }), control(SETTINGS.ai, { checked: false })]);

    // No earlier meal is offered again, and AI has to be allowed anew.
    await openLogFood(device);
    await device.waitForAll([AI_IS_OFF, absent(/^log again$/i), absent(/banana/i)]);
  });
});

describe('someone under 18', () => {
  const app = journey('under-18', { start: 'welcome' });

  const keptOut = [ADULTS_ONLY, absent(AGE_QUESTION), absent('Continue'), absent('Diary'), absent('Log food'), absent(WAYS.search)];

  it('is told that the app is made for adults, and is given nothing to press', async () => {
    const { device, shot } = app;
    // One year short of the youngest age the app is made for.
    await device.fill(AGE_QUESTION, '17');
    await device.tap('Continue');
    await device.waitForAll(keptOut, { timeoutMs: SAVE_MS });
    await shot('made-for-adults');

    const pressable = (await device.nodes()).filter((node) => isVisible(node) && node.clickable);
    expect(pressable.map((node) => node.text || node.label || node.className)).toEqual([]);
  });

  it('is still kept out after the app was closed and opened again', async () => {
    const { device } = app;
    await device.relaunch();
    await device.waitForAll(keptOut, { timeoutMs: COLD_START_MS });
  });

  it('is kept out when a link from outside asks for a screen of the app', async () => {
    const { device, shot } = app;
    await device.openLink('add');
    await device.staysAs(keptOut);
    await shot('after-a-link');
  });
});
