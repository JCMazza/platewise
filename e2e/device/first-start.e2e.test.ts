import { describe, expect, it } from 'vitest';
import { PRIVACY_SUMMARY, PRIVACY_UPDATED } from '../../apps/mobile/src/features/legal/privacy-policy';
import { absent, control, findControls } from './screen';
import {
  AGE_QUESTION,
  COLD_START_MS,
  EMPTY_DIARY,
  PRIVACY_LINK,
  SAVE_MS,
  SETTINGS,
  UP,
  WAYS,
  WELCOME_HEADLINE,
  dayTotal,
  journey,
  stripDay,
  targetRow,
} from './support';

const AGE_HINT = 'Your answer stays on this phone.';
const AGE_PROBLEM = 'Enter your age in years';

describe('the first start', () => {
  const app = journey('first-start', { start: 'welcome' });

  it('opens on the welcome screen, with one question and no way around it', async () => {
    const { device, shot } = app;
    const welcome = [
      WELCOME_HEADLINE,
      AGE_QUESTION,
      AGE_HINT,
      PRIVACY_LINK,
      control('Continue', { enabled: false }),
      absent('Diary'),
      absent('Log food'),
    ];
    await device.waitForAll(welcome);
    expect(await device.fieldText(AGE_QUESTION)).toBe('');
    await shot('welcome');

    // A link from outside the app asks for the Log food screen. The question stays where it is.
    await device.openLink('add');
    await device.staysAs([...welcome, absent(WAYS.search)]);
  });

  it('shows the privacy notes before anything is answered, and comes back to the question', async () => {
    const { device, shot } = app;
    await device.tap(PRIVACY_LINK);
    await device.waitForAll(['Privacy', `Last updated ${PRIVACY_UPDATED}`, 'In short', ...PRIVACY_SUMMARY, absent(AGE_QUESTION)]);
    await shot('privacy-notes');

    await device.back();
    await device.waitForAll([WELCOME_HEADLINE, control('Continue', { enabled: false })]);
    expect(await device.fieldText(AGE_QUESTION)).toBe('');
  });

  it('takes an age that a person can have, and says so when it is not one', async () => {
    const { device, shot } = app;
    await device.fill(AGE_QUESTION, '0');
    await device.waitForAll([AGE_PROBLEM, control('Continue', { enabled: false })]);

    // The youngest age the app is made for.
    await device.fill(AGE_QUESTION, '18');
    await device.waitForAll([AGE_HINT, absent(AGE_PROBLEM), control('Continue', { enabled: true })]);
    await shot('age-typed');
  });

  it('opens an empty diary once the question is answered', async () => {
    const { device, shot } = app;
    await device.tap('Continue');
    await device.waitForAll(
      [
        EMPTY_DIARY,
        'Today',
        dayTotal(0, 0),
        'Set a target',
        control(stripDay('Today', { hasEntries: false }), { selected: true }),
        control(stripDay('Yesterday', { hasEntries: false }), { selected: false }),
        'Previous day',
        // There is no tomorrow to move on to.
        control('Next day', { enabled: false }),
        control('Diary', { selected: true }),
        control('Trends', { selected: false }),
        control('Settings', { selected: false }),
        absent(AGE_QUESTION),
      ],
      { timeoutMs: SAVE_MS },
    );
    // Logging is offered twice: in the middle of the empty day, and by the round button that is always there.
    expect(findControls(await device.nodes(), 'Log food')).toHaveLength(2);
    await shot('empty-diary');
  });

  it('starts with nothing in Trends, no target, and AI analysis switched off', async () => {
    const { device, shot } = app;
    await device.tap('Trends');
    await device.waitForAll(['Nothing to show yet', control('Trends', { selected: true })]);
    await shot('trends');

    await device.tap('Settings');
    await device.waitForAll([
      targetRow(),
      control(SETTINGS.hideNumbers, { checked: false }),
      control(SETTINGS.ai, { checked: false }),
      control('Settings', { selected: true }),
    ]);
    await shot('settings');
  });

  it('follows a link from outside to a screen of the app, now that the question is answered', async () => {
    const { device } = app;
    await device.openLink('add');
    await device.waitForAll(Object.values(WAYS));
    await device.tap(UP);
    await device.waitForAll([control('Settings', { selected: true }), absent(WAYS.search)]);
  });

  it('does not ask again after the app was closed', async () => {
    const { device } = app;
    await device.relaunch();
    await device.waitForAll([EMPTY_DIARY, dayTotal(0, 0), absent(AGE_QUESTION)], { timeoutMs: COLD_START_MS });
  });
});
