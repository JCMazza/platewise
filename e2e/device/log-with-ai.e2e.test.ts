import { describe, it } from 'vitest';
import { absent, control } from './screen';
import {
  AI_IS_OFF,
  AI_QUESTION,
  ANSWER_MS,
  CHECK_YOUR_MEAL,
  SAMPLE_RESULT,
  SAVE_MS,
  SETTINGS,
  UP,
  WAYS,
  addToDiary,
  dayTotal,
  journey,
  openLogFood,
} from './support';

/**
 * The API runs without a model key, so every answer comes from its demo models and the app marks it
 * as a sample. What they answer is fixed, which is what lets these tests name foods and totals.
 */
const DESCRIBED = {
  text: 'chicken and rice',
  total: '325 kcal, estimated range 250–440 kcal',
  items: ['Chicken, about 100 g · 196 kcal (140–290 kcal)', 'Rice, about 100 g · 129 kcal (90–190 kcal)'],
} as const;

/** The same meal once somebody has said how much of each there was. What is known has no range any more. */
const WEIGHED = {
  grams: ['150', '180'],
  items: ['Chicken, 150 g · 294 kcal', 'Rice, 180 g · 232 kcal'],
  meal: 'Chicken and rice, 526 kcal · 2 items',
  kcal: 526,
} as const;

const PHOTOGRAPHED = {
  total: '684 kcal, estimated range 590–800 kcal',
  items: [
    'Baked salmon fillet, about 150 g · 411 kcal (330–510 kcal)',
    'White rice, about 170 g · 219 kcal (170–280 kcal)',
    'Broccoli, about 85 g · 54 kcal (40–70 kcal)',
  ],
  question: 'Was the rice cooked with butter or oil?',
  answers: ['No, plain', 'A little', 'Quite a bit'],
  meal: 'Salmon, rice and broccoli, about 684 kcal · 3 items',
  kcal: 684,
} as const;

const CAMERA_IS_OFF = 'Camera access is off';
/** What Android asks. The words are the system's, in English. */
const SYSTEM_QUESTION = 'Allow Platewise to take pictures and record video?';
const SYSTEM_ANSWERS = ['While using the app', 'Only this time', 'Don’t allow'] as const;

describe('logging with AI, answered by the demo server', () => {
  const app = journey('log-with-ai');

  it('asks before anything is sent, and takes no for an answer', async () => {
    const { device, shot } = app;
    await openLogFood(device);
    await device.waitFor(AI_IS_OFF);
    await device.tap(WAYS.describe);
    await device.waitForAll([
      AI_QUESTION,
      'What is sent',
      'Who receives it',
      'What is never sent',
      control('Allow AI analysis', { enabled: true }),
      control('Log without AI', { enabled: true }),
    ]);
    await shot('ai-question');

    // No leads to the search, which needs no AI. The question is not in the way back from there.
    await device.tap('Log without AI');
    await device.waitForField('Search foods');
    await device.tap(UP);
    await device.waitForAll([WAYS.describe, AI_IS_OFF, absent(AI_QUESTION)]);
  });

  it('reads a described meal once AI is allowed, and marks the answer as a sample', async () => {
    const { device, shot } = app;
    await device.tap(WAYS.describe);
    await device.tap('Allow AI analysis');
    // Nothing to send yet.
    await device.waitForControl('Continue', { enabled: false });
    await device.fill('What did you have?', DESCRIBED.text);
    await shot('described');
    await device.tap('Continue');
    await device.waitForAll([CHECK_YOUR_MEAL, SAMPLE_RESULT, DESCRIBED.total, ...DESCRIBED.items, control('Add to diary', { enabled: true })], {
      timeoutMs: ANSWER_MS,
    });
    await shot('sample-result-for-the-description');
  });

  it('takes the amounts somebody types over the estimates, digit by digit', async () => {
    const { device, shot } = app;
    for (const [index, estimate] of DESCRIBED.items.entries()) {
      await device.scrollAndTap(estimate);
      await device.scrollTo('Amount (g)');
      await device.typeOver('Amount (g)', WEIGHED.grams[index] ?? '');
      await device.waitFor(WEIGHED.items[index] ?? '');
      await shot(`amount-typed-over-${index + 1}`);
      // Folded away again, so that the next food has the only field of that name.
      await device.hideKeyboard();
      await device.scrollAndTap(WEIGHED.items[index] ?? '', { direction: 'up' });
    }

    await addToDiary(device, WEIGHED.meal);
    await device.waitForAll([WEIGHED.meal, dayTotal(WEIGHED.kcal, 1)]);
  });

  it('opens the camera only after the phone has been asked for it', async () => {
    const { device, shot } = app;
    await openLogFood(device);
    // AI was allowed a moment ago, so the camera is not behind that question any more.
    await device.waitForAll([WAYS.camera, absent(AI_IS_OFF)]);
    await device.tap(WAYS.camera);
    await device.waitForAll([CAMERA_IS_OFF, control('Continue', { enabled: true }), control('Take photo', { enabled: false })]);
    await shot('camera-is-off');

    await device.tap('Continue');
    await device.waitForAll([SYSTEM_QUESTION, ...SYSTEM_ANSWERS]);
    await shot('the-phone-asks');

    await device.tap(SYSTEM_ANSWERS[0]);
    await device.waitForAll([control('Take photo', { enabled: true }), control('Photo', { checked: true }), absent(CAMERA_IS_OFF), absent(SYSTEM_QUESTION)], {
      timeoutMs: ANSWER_MS,
    });
    await shot('camera');
  });

  it('reads a photo, asks about what it could not see, and saves the meal', async () => {
    const { device, shot } = app;
    await device.tap('Take photo');
    await device.waitForAll(
      [CHECK_YOUR_MEAL, 'Your picture', SAMPLE_RESULT, PHOTOGRAPHED.question, ...PHOTOGRAPHED.answers, 'Skip', PHOTOGRAPHED.total],
      { timeoutMs: ANSWER_MS },
    );
    await shot('sample-result-for-the-photo');

    // The demo server takes the answer and leaves the meal as it is.
    await device.tap(PHOTOGRAPHED.answers[0]);
    await device.waitForAll(['Correction applied', 'Undo', SAMPLE_RESULT, PHOTOGRAPHED.total, absent(PHOTOGRAPHED.question)], { timeoutMs: ANSWER_MS });
    for (const item of PHOTOGRAPHED.items) await device.scrollTo(item);
    await shot('foods-of-the-photo');

    await addToDiary(device, PHOTOGRAPHED.meal);
    await device.waitForAll([WEIGHED.meal, PHOTOGRAPHED.meal, dayTotal(WEIGHED.kcal + PHOTOGRAPHED.kcal, 2)], { timeoutMs: SAVE_MS });
    await shot('diary-with-both');
  });

  it('asks again once AI analysis has been switched off in Settings', async () => {
    const { device } = app;
    await device.tap('Settings');
    await device.waitForControl(SETTINGS.ai, { checked: true });
    await device.tap(SETTINGS.ai);
    await device.waitForControl(SETTINGS.ai, { checked: false });

    await openLogFood(device);
    await device.waitFor(AI_IS_OFF);
    await device.tap(WAYS.camera);
    await device.waitForAll([AI_QUESTION, control('Allow AI analysis', { enabled: true })]);
  });
});
