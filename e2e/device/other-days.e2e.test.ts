import { beforeAll, describe, it } from 'vitest';
import { absent, control } from './screen';
import { BANANA, CHECK_YOUR_MEAL, EMPTY_DIARY, SAVE_MS, dayTotal, journey, logFromSearch, stripDay } from './support';

/** The title above the earlier meals. Titles are drawn in capitals, and Android passes them on like that. */
const LOG_AGAIN = 'LOG AGAIN';

describe('meals of other days', () => {
  const app = journey('other-days');

  beforeAll(async () => {
    await logFromSearch(app.device);
  });

  it('moves a meal to the day before, and shows it there', async () => {
    const { device, shot } = app;
    await device.tap(BANANA.meal);
    await device.waitForAll([CHECK_YOUR_MEAL, BANANA.item]);
    await device.scrollAndTap('A day earlier');
    await device.waitForAll(['Yesterday', 'A day later']);
    await device.tap('Save changes');
    // On today the meal would seem lost, so the diary turns to the day it went to.
    await device.waitForAll(
      [
        'Yesterday',
        BANANA.meal,
        dayTotal(BANANA.kcal, 1),
        control(stripDay('Yesterday', { hasEntries: true }), { selected: true }),
        control(stripDay('Today', { hasEntries: false }), { selected: false }),
        absent(CHECK_YOUR_MEAL),
      ],
      { timeoutMs: SAVE_MS },
    );
    await shot('on-yesterday');
  });

  it('goes back to today, which has nothing in it any more and offers the meal again', async () => {
    const { device, shot } = app;
    // The button for it comes before the day of the week strip, which has more words in its name.
    await device.tap('Today');
    await device.waitForAll([
      EMPTY_DIARY,
      dayTotal(0, 0),
      LOG_AGAIN,
      'Banana, raw',
      control(stripDay('Today', { hasEntries: false }), { selected: true }),
      absent(BANANA.meal),
    ]);
    await shot('today-is-empty');
  });

  it('logs a meal of another day again, after a look at it', async () => {
    const { device } = app;
    await device.scrollAndTap('Banana, raw');
    await device.waitForAll([CHECK_YOUR_MEAL, BANANA.item, control('Add to diary', { enabled: true })]);
    await device.tap('Add to diary');
    await device.waitForAll(
      [
        BANANA.meal,
        dayTotal(BANANA.kcal, 1),
        control(stripDay('Today', { hasEntries: true }), { selected: true }),
        control(stripDay('Yesterday', { hasEntries: true }), { selected: false }),
      ],
      { timeoutMs: SAVE_MS },
    );
  });

  it('opens a day of the chart in the diary', async () => {
    const { device, shot } = app;
    await device.tap('Trends');
    // Both days are in the chart. Only yesterday is over, so the average is made of that one.
    await device.waitForAll([`Today: ${BANANA.kcal} kcal`, 'Based on 1 of 6 days. Today and empty days are left out.']);
    await device.tap(`Yesterday, ${BANANA.kcal} kcal`);
    await device.waitForAll([`Yesterday: ${BANANA.kcal} kcal`, control(`Yesterday, ${BANANA.kcal} kcal`, { selected: true })]);
    await shot('yesterday-in-trends');

    await device.tap('Open this day');
    await device.waitForAll([
      BANANA.meal,
      control(stripDay('Yesterday', { hasEntries: true }), { selected: true }),
      control('Diary', { selected: true }),
      absent(`Yesterday: ${BANANA.kcal} kcal`),
    ]);
  });
});
