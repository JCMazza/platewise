import { beforeAll, describe, expect, it } from 'vitest';
import { absent, control } from './screen';
import {
  AGE_QUESTION,
  BANANA,
  CHECK_YOUR_MEAL,
  COLD_START_MS,
  FILES_ARE_CLOSED,
  OAT_BAR,
  SAVE_MS,
  SETTINGS,
  UP,
  dayTotal,
  journey,
  logByHand,
  logFromSearch,
  stripDay,
  targetRow,
} from './support';

/** The banana once its amount is changed from 126 g to 200 g. The catalogue gives it 97 kcal in 100 g. */
const MORE_BANANA = {
  afterOneStep: 'Banana, raw, 136 g · 132 kcal',
  item: 'Banana, raw, 200 g · 194 kcal',
  meal: 'Banana, raw, 194 kcal · 1 item',
  kcal: 194,
} as const;

const DELETE_QUESTION = 'Delete this meal?';
const TARGET = 2000;
/** Below what the app takes as a target. */
const TOO_LOW = 1400;

/** With numbers hidden the diary lists a meal by its name and how many foods it has. */
const BANANA_WITHOUT_NUMBERS = 'Banana, raw, 1 item';
const CALORIES = /kcal/i;
const MACROS = /\b(Protein|Carbs|Fat)\b/;

describe('the diary', () => {
  const app = journey('diary');

  // A day to work on: a banana from the catalogue and an oat bar typed in by hand.
  beforeAll(async () => {
    await logFromSearch(app.device);
    await logByHand(app.device);
  });

  it('changes how much of a food there was, and adds the day up again', async () => {
    const { device, shot } = app;
    await device.waitForAll([BANANA.meal, OAT_BAR.meal, dayTotal(BANANA.kcal + OAT_BAR.kcal, 2)]);
    await shot('two-meals');

    await device.tap(BANANA.meal);
    await device.waitForAll([CHECK_YOUR_MEAL, BANANA.item, `${BANANA.kcal} kcal`, control('Save changes', { enabled: true })]);
    await device.tap(BANANA.item);
    expect(await device.fieldText('Amount (g)')).toBe('126');

    await device.tap('10 grams more');
    await device.waitForAll([MORE_BANANA.afterOneStep, '132 kcal']);
    expect(await device.fieldText('Amount (g)')).toBe('136');

    await device.fill('Amount (g)', '200');
    await device.waitForAll([MORE_BANANA.item, `${MORE_BANANA.kcal} kcal`]);
    await shot('amount-changed');

    await device.tap('Save changes');
    await device.waitForAll(
      [MORE_BANANA.meal, OAT_BAR.meal, dayTotal(MORE_BANANA.kcal + OAT_BAR.kcal, 2), absent(BANANA.meal), absent(CHECK_YOUR_MEAL)],
      { timeoutMs: SAVE_MS },
    );
    await shot('amount-saved');
  });

  it('deletes a meal only after asking, and keeps it when the answer is Cancel', async () => {
    const { device, shot } = app;
    await device.tap(OAT_BAR.meal);
    await device.waitForAll([CHECK_YOUR_MEAL, OAT_BAR.item, control('Save changes', { enabled: true })]);
    await device.scrollAndTap('Delete meal');
    await device.waitForAll([DELETE_QUESTION, 'This cannot be undone.', 'Delete', 'Cancel']);
    await shot('delete-question');

    await device.tap('Cancel');
    await device.waitForAll(['Delete meal', control('Save changes', { enabled: true }), absent(DELETE_QUESTION)]);
    await device.tap(UP);
    await device.waitForAll([OAT_BAR.meal, MORE_BANANA.meal, dayTotal(MORE_BANANA.kcal + OAT_BAR.kcal, 2)]);

    await device.tap(OAT_BAR.meal);
    await device.waitForAll([CHECK_YOUR_MEAL, OAT_BAR.item]);
    await device.scrollAndTap('Delete meal');
    await device.waitFor(DELETE_QUESTION);
    await device.tap('Delete');
    await device.waitForAll(
      [MORE_BANANA.meal, dayTotal(MORE_BANANA.kcal, 1), absent(OAT_BAR.meal), absent(DELETE_QUESTION), absent(CHECK_YOUR_MEAL)],
      { timeoutMs: SAVE_MS },
    );
    await shot('one-meal-left');
  });

  it('leaves nothing of the deleted meal in the files of the app', async (context) => {
    const { device } = app;
    const isStored = await device.isStored(OAT_BAR.name);
    context.skip(isStored === undefined, FILES_ARE_CLOSED);
    expect(isStored).toBe(false);
    // The other meal is found, so this is the right place to look.
    expect(await device.isStored('Banana, raw')).toBe(true);
  });

  it('takes a daily target that is typed in, and shows the day against it', async () => {
    const { device, shot } = app;
    await device.tap('Set a target');
    await device.waitForAll(['Daily target', control('Suggest one', { checked: true }), control('I have a number', { checked: false })]);
    await device.tap('I have a number');
    await device.waitForAll([
      control('I have a number', { checked: true }),
      control('Use this target', { enabled: false }),
      'The lowest target we support is 1,500 kcal. Going lower needs medical supervision.',
    ]);
    expect(await device.fieldText('Calories a day (kcal)')).toBe('');

    await device.fill('Calories a day (kcal)', String(TOO_LOW));
    await device.waitForControl('Use this target', { enabled: false });
    await device.fill('Calories a day (kcal)', String(TARGET));
    await device.waitForControl('Use 2,000 kcal a day', { enabled: true });
    await shot('target-typed');

    await device.tap('Use 2,000 kcal a day');
    await device.waitForAll([dayTotal(MORE_BANANA.kcal, 1, TARGET), MORE_BANANA.meal, absent('Set a target')], { timeoutMs: SAVE_MS });
    await shot('day-against-target');
  });

  it('shows the day in Trends', async () => {
    const { device, shot } = app;
    await device.tap('Trends');
    await device.waitForAll([
      control('7 days', { checked: true }),
      `Today: ${MORE_BANANA.kcal} kcal`,
      control(`Today, ${MORE_BANANA.kcal} kcal`, { selected: true }),
      control('Yesterday, nothing logged', { selected: false }),
      // The average of the days that have entries, which is this one day.
      `${MORE_BANANA.kcal} kcal of about 2,000 kcal`,
      'Based on 1 of 7 days. Empty days are left out.',
    ]);
    await shot('trends');

    await device.tap('30 days');
    await device.waitForAll([
      control('30 days', { checked: true }),
      `Today: ${MORE_BANANA.kcal} kcal`,
      'Based on 1 of 30 days. Empty days are left out.',
    ]);
    await device.tap('7 days');
    await device.waitForAll([control('7 days', { checked: true }), 'Based on 1 of 7 days. Empty days are left out.']);
  });

  it('shows no calories on the diary or in Trends once numbers are hidden', async () => {
    const { device, shot } = app;
    await device.tap('Settings');
    await device.waitForAll([targetRow(TARGET), control(SETTINGS.hideNumbers, { checked: false })]);
    await device.tap(SETTINGS.hideNumbers);
    await device.waitForAll([control(SETTINGS.hideNumbers, { checked: true }), 'Daily target, On', absent(CALORIES)]);
    await shot('settings-numbers-hidden');

    await device.tap('Diary');
    await device.waitForAll([
      BANANA_WITHOUT_NUMBERS,
      'Today',
      control(stripDay('Today', { hasEntries: true }), { selected: true }),
      control('Diary', { selected: true }),
      absent(CALORIES),
      absent(MACROS),
    ]);
    await shot('diary-numbers-hidden');

    await device.tap('Trends');
    await device.waitForAll(['You logged on 1 of 7 days.', control('Trends', { selected: true }), absent(CALORIES), absent(MACROS)]);
    await shot('trends-numbers-hidden');
  });

  it('keeps the meal, the target and the setting when the app is closed and opened again', async () => {
    const { device, shot } = app;
    await device.relaunch();
    await device.waitForAll(
      [BANANA_WITHOUT_NUMBERS, control(stripDay('Today', { hasEntries: true }), { selected: true }), absent(CALORIES), absent(AGE_QUESTION)],
      { timeoutMs: COLD_START_MS },
    );

    await device.tap('Settings');
    await device.waitForAll([control(SETTINGS.hideNumbers, { checked: true }), 'Daily target, On']);
    await device.tap(SETTINGS.hideNumbers);
    await device.waitForAll([control(SETTINGS.hideNumbers, { checked: false }), targetRow(TARGET)]);

    // The numbers are back as they were: the changed amount, without the deleted meal, against the target.
    await device.tap('Diary');
    await device.waitForAll([MORE_BANANA.meal, dayTotal(MORE_BANANA.kcal, 1, TARGET), absent(OAT_BAR.meal)]);
    await shot('after-restart');
  });
});
