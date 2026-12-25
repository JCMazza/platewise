import { describe, expect, it } from 'vitest';
import { absent, control } from './screen';
import {
  AI_IS_OFF,
  AI_QUESTION,
  BANANA,
  CHECK_YOUR_MEAL,
  EMPTY_DIARY,
  OAT_BAR,
  SAMPLE_RESULT,
  SAVE_MS,
  SETTINGS,
  WAYS,
  dayTotal,
  journey,
  openLogFood,
  stripDay,
} from './support';

describe('logging without AI', () => {
  const app = journey('log-without-ai');

  it('offers every way to log on one screen, and says that AI is off until it is allowed', async () => {
    const { device, shot } = app;
    await openLogFood(device);
    await device.waitForAll([...Object.values(WAYS), AI_IS_OFF]);
    await shot('ways-to-log');
  });

  it('finds a food by its name and puts it into the diary once it has been checked', async () => {
    const { device, shot } = app;
    await device.tap(WAYS.search);
    await device.fill('Search foods', BANANA.query);
    await device.waitFor(BANANA.result);
    await shot('search');

    await device.tap(BANANA.result);
    await device.waitForAll([
      CHECK_YOUR_MEAL,
      `${BANANA.kcal} kcal`,
      BANANA.item,
      BANANA.source,
      control('Add to diary', { enabled: true }),
      // Nothing was estimated and nobody was asked: these are the values of the catalogue.
      absent(SAMPLE_RESULT),
      absent(AI_QUESTION),
    ]);
    await shot('check-the-banana');

    await device.tap('Add to diary');
    await device.waitForAll(
      [BANANA.meal, dayTotal(BANANA.kcal, 1), control(stripDay('Today', { hasEntries: true }), { selected: true }), absent(EMPTY_DIARY)],
      { timeoutMs: SAVE_MS },
    );
    await shot('diary-with-one-meal');
  });

  it('takes a food typed in by hand, once it has a name and its calories', async () => {
    const { device, shot } = app;
    await openLogFood(device);
    await device.tap(WAYS.manual);
    await device.waitForControl('Add', { enabled: false });
    expect(await device.fieldText('Name')).toBe('');

    await device.fill('Name', OAT_BAR.name);
    // A name alone is not an entry: the calories are what the diary adds up.
    await device.waitForControl('Add', { enabled: false });
    await device.fill('Calories (kcal)', String(OAT_BAR.kcal));
    await device.waitForControl('Add', { enabled: true });
    await shot('typed-in');

    await device.tap('Add');
    await device.waitForAll([
      CHECK_YOUR_MEAL,
      `${OAT_BAR.kcal} kcal`,
      OAT_BAR.item,
      'Entered by you',
      control('Add to diary', { enabled: true }),
      absent(SAMPLE_RESULT),
      absent(AI_QUESTION),
    ]);
    await shot('check-the-oat-bar');

    await device.tap('Add to diary');
    await device.waitFor(OAT_BAR.meal, { timeoutMs: SAVE_MS });
  });

  it('lists both in the diary and adds them up', async () => {
    const { device, shot } = app;
    await device.waitForAll([
      BANANA.meal,
      OAT_BAR.meal,
      dayTotal(BANANA.kcal + OAT_BAR.kcal, 2),
      control(stripDay('Today', { hasEntries: true }), { selected: true }),
      control('Diary', { selected: true }),
    ]);
    await shot('diary-with-both');

    await device.tap('Trends');
    await device.waitForAll([`Today: ${BANANA.kcal + OAT_BAR.kcal} kcal`, 'Based on 1 of 7 days. Empty days are left out.']);
  });

  it('did all of it without AI, which nobody was asked to allow', async () => {
    const { device } = app;
    await device.tap('Settings');
    await device.waitForControl(SETTINGS.ai, { checked: false });
    await openLogFood(device);
    await device.waitFor(AI_IS_OFF);
  });
});
