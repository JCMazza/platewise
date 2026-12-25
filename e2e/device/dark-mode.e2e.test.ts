import { describe, expect, it } from 'vitest';
import { PRIVACY_SUMMARY } from '../../apps/mobile/src/features/legal/privacy-policy';
import { absent, control, type Expected } from './screen';
import {
  AGE_QUESTION,
  AI_IS_OFF,
  AI_QUESTION,
  BANANA,
  CHECK_YOUR_MEAL,
  EMPTY_DIARY,
  PRIVACY_LINK,
  SAVE_MS,
  SETTINGS,
  UP,
  WAYS,
  WELCOME_HEADLINE,
  dayTotal,
  enterAsAdult,
  journey,
  openLogFood,
  stripDay,
  targetRow,
} from './support';

/**
 * How light a screen is on average, from 0 (black) to 1 (white). On the emulator the screens of this
 * journey measure 0.86 to 0.95 in the light theme and 0.05 to 0.13 in the dark one, so a screen
 * between these two limits is neither.
 */
const LIGHT_ABOVE = 0.7;
const DARK_BELOW = 0.3;
/** The theme follows the phone within a second. */
const SOON = { timeout: 20_000, interval: 300 } as const;

/**
 * A test cannot tell whether a screen looks right. It can tell that the screen is dark and still
 * says what it should, and it keeps a picture of each one for a person to look at:
 * `e2e/artifacts/device/dark-mode-*.png`.
 */
describe('dark mode', () => {
  const app = journey('dark-mode', { start: 'welcome' });

  /** Waits for a screen by its words, keeps a picture of it, and checks that it is dark. */
  async function seenInTheDark(name: string, words: readonly Expected[], timeoutMs?: number): Promise<void> {
    const { device, shot } = app;
    await device.waitForAll(words, timeoutMs === undefined ? {} : { timeoutMs });
    const picture = await shot(name);
    await expect
      .poll(() => device.brightness(), { ...SOON, message: `The screen "${name}" should be dark (0 is black, 1 is white). Picture: ${picture}` })
      .toBeLessThan(DARK_BELOW);
  }

  it('turns dark with the phone while the app is open', async () => {
    const { device, shot } = app;
    const welcome = [WELCOME_HEADLINE, AGE_QUESTION, PRIVACY_LINK, control('Continue', { enabled: false })];
    await device.setDarkMode(false);
    await device.waitForAll(welcome);
    await expect.poll(() => device.brightness(), { ...SOON, message: 'The welcome screen should be light to begin with.' }).toBeGreaterThan(LIGHT_ABOVE);
    await shot('welcome-in-the-light');

    await device.setDarkMode(true);
    await expect.poll(() => device.brightness(), { ...SOON, message: 'The welcome screen should have turned dark.' }).toBeLessThan(DARK_BELOW);
    await seenInTheDark('welcome', welcome);
  });

  it('shows the privacy notes', async () => {
    const { device } = app;
    await device.tap(PRIVACY_LINK);
    await seenInTheDark('privacy-notes', ['Privacy', 'In short', ...PRIVACY_SUMMARY]);
    await device.back();
    await device.waitFor(WELCOME_HEADLINE);
  });

  it('shows the empty diary, the ways to log and the question about AI', async () => {
    const { device } = app;
    await enterAsAdult(device);
    await seenInTheDark('empty-diary', [
      EMPTY_DIARY,
      'Today',
      dayTotal(0, 0),
      'Set a target',
      control(stripDay('Today', { hasEntries: false }), { selected: true }),
      control('Diary', { selected: true }),
      'Trends',
      'Settings',
    ]);

    await openLogFood(device);
    await seenInTheDark('ways-to-log', [...Object.values(WAYS), AI_IS_OFF]);

    await device.tap(WAYS.describe);
    await seenInTheDark('ai-question', [AI_QUESTION, 'What is sent', 'Who receives it', 'What is never sent', 'Allow AI analysis', 'Log without AI']);
    await device.tap('Log without AI');
    await device.waitForField('Search foods');
  });

  it('shows a search, the meal to check and the day it lands in', async () => {
    const { device } = app;
    await device.fill('Search foods', BANANA.query);
    await seenInTheDark('search', [BANANA.result]);

    await device.tap(BANANA.result);
    await seenInTheDark('check-your-meal', [CHECK_YOUR_MEAL, `${BANANA.kcal} kcal`, BANANA.item, BANANA.source, 'Add another food', 'Add to diary']);

    await device.tap('Add to diary');
    const today = control(stripDay('Today', { hasEntries: true }), { selected: true });
    await seenInTheDark('diary-with-a-meal', [BANANA.meal, dayTotal(BANANA.kcal, 1), today], SAVE_MS);
  });

  it('shows the target, Trends, Settings and how it works', async () => {
    const { device } = app;
    await device.tap('Set a target');
    await seenInTheDark('target', [
      'Daily target',
      'Optional. The diary works just as well without a target.',
      control('Suggest one', { checked: true }),
      'I have a number',
    ]);
    await device.tap(UP);
    await device.waitFor(BANANA.meal);

    await device.tap('Trends');
    await seenInTheDark('trends', [
      `Today: ${BANANA.kcal} kcal`,
      control(`Today, ${BANANA.kcal} kcal`, { selected: true }),
      'Based on 1 of 7 days. Empty days are left out.',
    ]);

    await device.tap('Settings');
    const settings = [targetRow(), SETTINGS.hideNumbers, SETTINGS.ai, 'Export diary, A CSV file for any spreadsheet', SETTINGS.deleteAll, SETTINGS.about];
    await seenInTheDark('settings', settings);

    await device.tap(SETTINGS.about);
    await seenInTheDark('how-it-works', [
      'How it works',
      'The range shows how unsure the amount is.',
      'Platewise gives estimates, not medical advice.',
    ]);
    await device.tap(UP);
    await device.waitForAll(settings);
  });

  it('asks its questions in a dark dialog', async () => {
    const { device } = app;
    await device.tap(SETTINGS.deleteAll);
    await seenInTheDark('question', ['Delete everything?', 'Delete everything', 'Cancel']);
    await device.tap('Cancel');
    await device.waitForAll([SETTINGS.deleteAll, absent('Delete everything?')]);
  });

  it('turns light again with the phone', async () => {
    const { device, shot } = app;
    await device.setDarkMode(false);
    await expect.poll(() => device.brightness(), { ...SOON, message: 'Settings should have turned light again.' }).toBeGreaterThan(LIGHT_ABOVE);
    await device.waitForAll([targetRow(), SETTINGS.hideNumbers, SETTINGS.ai, SETTINGS.deleteAll]);
    await shot('settings-in-the-light');
  });
});
