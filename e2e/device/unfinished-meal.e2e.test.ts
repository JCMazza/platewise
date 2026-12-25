import { describe, it } from 'vitest';
import { absent, control } from './screen';
import {
  BANANA,
  CHECK_YOUR_MEAL,
  COLD_START_MS,
  EMPTY_DIARY,
  OAT_BAR,
  SAVE_MS,
  UP,
  WAYS,
  addToDiary,
  dayTotal,
  journey,
  openLogFood,
} from './support';

/** The row in the diary that leads back to a meal nobody has saved yet. */
const UNFINISHED = 'Unfinished meal, Not saved yet. Tap to continue.';
/** The same for a meal of the diary that was changed. */
const CHANGED = `Unsaved changes, Tap to go on with “Banana, raw”.`;
/** What the ways to log food say while there is a meal they would add to. */
const ADDING = 'Adding to your meal, Banana, raw';
const UNFINISHED_QUESTION = 'You have an unfinished meal';
const CHANGED_QUESTION = 'You have unsaved changes';
const DISCARD_QUESTION = 'Discard this meal?';
/** The banana with ten grams more, which nobody has saved. */
const MORE_BANANA = 'Banana, raw, 136 g · 132 kcal';

describe('a meal that is not saved yet', () => {
  const app = journey('unfinished-meal');

  it('waits in the diary when somebody goes back, and counts for nothing until it is saved', async () => {
    const { device, shot } = app;
    await openLogFood(device);
    await device.tap(WAYS.search);
    await device.fill('Search foods', BANANA.query);
    await device.tap(BANANA.result);
    await device.waitForAll([CHECK_YOUR_MEAL, BANANA.item, control('Add to diary', { enabled: true })]);

    // Below the meal are the ways to log food, which would add to it, and below those the diary.
    await device.tap(UP);
    await device.waitForAll([ADDING, WAYS.search, absent(CHECK_YOUR_MEAL)]);
    await device.tap(UP);
    await device.waitForAll([UNFINISHED, EMPTY_DIARY, dayTotal(0, 0), absent(ADDING)]);
    await shot('waiting-in-the-diary');
  });

  it('is still there when somebody asks to log something else and then decides to keep it', async () => {
    const { device, shot } = app;
    await device.tap('Log food', { index: -1 });
    await device.waitForAll([UNFINISHED_QUESTION, 'Open it', 'Discard it', 'Keep it']);
    await shot('question');

    await device.tap('Keep it');
    await device.waitForAll([UNFINISHED, absent(UNFINISHED_QUESTION), absent(WAYS.search)]);
  });

  it('can be opened from that question, as it was left', async () => {
    const { device } = app;
    await device.tap('Log food', { index: -1 });
    await device.tap('Open it');
    await device.waitForAll([CHECK_YOUR_MEAL, BANANA.item, control('Add to diary', { enabled: true }), absent(UNFINISHED_QUESTION)]);
  });

  it('takes another food, and says so on the way there', async () => {
    const { device, shot } = app;
    await device.scrollAndTap('Add another food');
    await device.waitForAll([ADDING, WAYS.manual]);
    await shot('adding-to-the-meal');

    await device.tap(WAYS.manual);
    await device.fill('Name', OAT_BAR.name);
    await device.fill('Calories (kcal)', String(OAT_BAR.kcal));
    await device.tap('Add');
    await device.waitForAll([CHECK_YOUR_MEAL, BANANA.item, OAT_BAR.item, `${BANANA.kcal + OAT_BAR.kcal} kcal`]);
  });

  it('is still there after the app was closed, with everything in it', async () => {
    const { device, shot } = app;
    // The phone does the same when it needs the room, and tells neither the app nor the person.
    await device.relaunch();
    await device.waitForAll([UNFINISHED, EMPTY_DIARY, dayTotal(0, 0)], { timeoutMs: COLD_START_MS });
    await shot('after-the-app-was-closed');
    await device.tap(UNFINISHED);
    await device.waitForAll([CHECK_YOUR_MEAL, BANANA.item, OAT_BAR.item, control('Add to diary', { enabled: true })]);
  });

  it('makes way for something else once it is discarded', async () => {
    const { device } = app;
    await device.tap(UP);
    await device.waitFor(UNFINISHED);
    await device.tap('Log food', { index: -1 });
    await device.tap('Discard it');
    // Nothing is left that the next food could be added to.
    await device.waitForAll([WAYS.search, absent(UNFINISHED_QUESTION), absent(/^Adding to/)]);
    await device.tap(UP);
    await device.waitForAll([EMPTY_DIARY, dayTotal(0, 0), absent(UNFINISHED)]);
  });

  it('can be thrown away where it is checked, after one more question', async () => {
    const { device, shot } = app;
    await openLogFood(device);
    await device.tap(WAYS.manual);
    await device.fill('Name', OAT_BAR.name);
    await device.fill('Calories (kcal)', String(OAT_BAR.kcal));
    await device.tap('Add');
    await device.waitForAll([CHECK_YOUR_MEAL, OAT_BAR.item]);
    await device.scrollAndTap('Discard meal');
    await device.waitForAll([DISCARD_QUESTION, 'It is not in your diary yet.', 'Discard', 'Keep']);
    await shot('discard-question');

    await device.tap('Keep');
    await device.waitForAll([CHECK_YOUR_MEAL, 'Discard meal', control('Add to diary', { enabled: true }), absent(DISCARD_QUESTION)]);

    await device.tap('Discard meal');
    await device.waitFor(DISCARD_QUESTION);
    await device.tap('Discard');
    await device.waitForAll([EMPTY_DIARY, dayTotal(0, 0), absent(UNFINISHED), absent(CHECK_YOUR_MEAL)], { timeoutMs: SAVE_MS });
  });
});

describe('changes that are not saved yet', () => {
  const app = journey('unsaved-changes');

  it('wait in the diary, which still has the meal as it was saved', async () => {
    const { device, shot } = app;
    await openLogFood(device);
    await device.tap(WAYS.search);
    await device.fill('Search foods', BANANA.query);
    await device.tap(BANANA.result);
    await device.waitFor(BANANA.item);
    await addToDiary(device, BANANA.meal);

    await device.tap(BANANA.meal);
    await device.waitForAll([CHECK_YOUR_MEAL, BANANA.item]);
    await device.tap(BANANA.item);
    await device.tap('10 grams more');
    await device.waitFor(MORE_BANANA);
    await device.tap(UP);
    await device.waitForAll([CHANGED, BANANA.meal, dayTotal(BANANA.kcal, 1), absent(CHECK_YOUR_MEAL)]);
    await shot('changes-waiting');
  });

  it('are there again when the row is tapped', async () => {
    const { device } = app;
    await device.tap(CHANGED);
    await device.waitForAll([CHECK_YOUR_MEAL, MORE_BANANA, control('Save changes', { enabled: true })]);
    await device.tap(UP);
    await device.waitFor(CHANGED);
  });

  it('go, and the saved meal stays, when they are discarded for something else', async () => {
    const { device, shot } = app;
    await device.tap('Log food', { index: -1 });
    await device.waitForAll([CHANGED_QUESTION, 'Open the meal', 'Discard changes', 'Keep them']);
    await shot('question-about-changes');

    await device.tap('Discard changes');
    await device.waitForAll([WAYS.search, absent(CHANGED_QUESTION)]);
    await device.tap(UP);
    await device.waitForAll([BANANA.meal, dayTotal(BANANA.kcal, 1), absent(CHANGED)]);
  });
});
