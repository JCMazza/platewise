import { toDay, type MealDraft } from '@platewise/core';
import { act, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { AccessibilityInfo, Keyboard, ScrollView, type ScrollViewInstance } from 'react-native';
import type { TestInstance } from 'test-renderer';
import { MealApiError } from '@/services/meal-api';
import { analysis, deferred, food, meal } from './support/fakes';
import { ADULT, goBack, openApp, press, type } from './support/open-app';

// The notices at the top of the check screen: when a meal counts as a sample, what a screen reader
// is told when a wait is over, and how somebody at the bottom of the screen gets to see them. The
// server is a fake in these tests, and its answers arrive when a test lets them, so the screen has
// shown the wait before it ends.

type Api = Awaited<ReturnType<typeof openApp>>['api'];

jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn(), getPendingResultAsync: async () => null }));

const TODAY = toDay(new Date());
const WORKING = 'Working out what this is…';
const CORRECTING = 'Applying your correction…';
const SAMPLE_RESULT = 'Sample result';
const CORRECTION_APPLIED = 'Correction applied';
const OFFLINE = 'Could not reach the server. Check your connection and try again.';
const QUESTION = 'Was the rice cooked with butter or oil?';

const RICE = food('rice', 'Rice', 130);
const CHICKEN = food('chicken', 'Chicken', 165);
const TURKEY = food('turkey', 'Turkey', 135);

/** What a server without an AI key answers to a description: sample foods, marked as such, and a question. */
const SAMPLE = analysis([RICE, CHICKEN], { demo: true, clarification: { question: QUESTION, options: ['No, plain', 'A little'] } });

/** From the diary to the check screen with a banana from the catalogue. Nothing was analysed, so nothing is a sample. */
async function searchBanana() {
  await press('Log food');
  await press(/^Search foods/);
  await type('Search foods', 'banana');
  await press(/^Banana, raw/);
  await screen.findByRole('button', { name: 'Add to diary' });
}

/** From the diary to the check screen by way of a description, as far as the wait for its answer. */
async function describeMeal(api: Api) {
  await press('Log food');
  return describeMore(api);
}

/** The same from the screen with the ways to log food, where “Add another food” leads as well. */
async function describeMore(api: Api) {
  const answer = deferred<MealDraft>();
  api.describe.mockReturnValue(answer.promise);
  await press(/^Describe it/);
  await type('What did you have?', 'chicken and rice');
  await press('Continue');
  await screen.findByText(WORKING);
  return answer;
}

/** Asks for a correction in words, as far as the wait for its answer. */
async function correct(api: Api) {
  const answer = deferred<MealDraft>();
  api.revise.mockReturnValue(answer.promise);
  await type('Something not right?', 'It was turkey, not chicken');
  await press('Fix it');
  await screen.findByText(CORRECTING);
  return answer;
}

/** A live region is a part of the screen that an Android phone reads out by itself whenever it changes. */
function isInLiveRegion(text: string): boolean {
  for (let node: TestInstance | null = screen.getByText(text); node; node = node.parent) {
    const live: unknown = node.props.accessibilityLiveRegion ?? node.props['aria-live'];
    if (live === 'polite' || live === 'assertive') return true;
  }
  return false;
}

describe('a correction answered with sample data', () => {
  it('marks a meal that was no sample before, and “Undo” takes the mark away with the correction', async () => {
    const { api } = await openApp();
    await searchBanana();
    expect(screen.queryByText(SAMPLE_RESULT)).toBeNull();

    // A server without an AI key sends the foods back as they came, and says that its answer is a sample.
    const answer = await correct(api);
    await act(async () => answer.resolve(analysis(api.revise.mock.calls[0]![0], { demo: true })));
    expect(await screen.findByText(CORRECTION_APPLIED)).toBeOnTheScreen();
    expect(screen.getByText(SAMPLE_RESULT)).toBeOnTheScreen();

    await press('Undo');
    expect(screen.queryByText(CORRECTION_APPLIED)).toBeNull();
    expect(screen.queryByText(SAMPLE_RESULT)).toBeNull();
    expect(screen.getByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();
  });

  it('leaves the mark on a meal that was a sample before the correction', async () => {
    const { api } = await openApp();
    const described = await describeMeal(api);
    await act(async () => described.resolve(SAMPLE));
    expect(await screen.findByText(SAMPLE_RESULT)).toBeOnTheScreen();

    const answer = await correct(api);
    await act(async () => answer.resolve(analysis([RICE, TURKEY], { demo: true })));
    expect(await screen.findByText(CORRECTION_APPLIED)).toBeOnTheScreen();

    await press('Undo');
    expect(screen.getByRole('button', { name: /^Chicken, about 100 g/ })).toBeOnTheScreen();
    expect(screen.getByText(SAMPLE_RESULT)).toBeOnTheScreen();
  });
});

describe('a question about the meal', () => {
  // A server with an AI key asks without calling its answer a sample, so the question can be the only notice there is.
  it('is asked when there is nothing else to say', async () => {
    const { api } = await openApp();
    const answer = await describeMeal(api);
    await act(async () => answer.resolve(analysis([RICE, CHICKEN], { clarification: { question: QUESTION, options: ['No, plain', 'A little'] } })));
    expect(await screen.findByText(QUESTION)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'A little' })).toBeOnTheScreen();
    expect(screen.queryByText(SAMPLE_RESULT)).toBeNull();
  });
});

describe('a correction that is taken back or followed by another one', () => {
  it('brings its question back on “Undo”, so it can be answered differently', async () => {
    const { api } = await openApp();
    const described = await describeMeal(api);
    await act(async () => described.resolve(SAMPLE));
    api.revise.mockResolvedValue(analysis([RICE, TURKEY]));
    await press('No, plain');
    expect(await screen.findByText(CORRECTION_APPLIED)).toBeOnTheScreen();
    expect(screen.queryByText(QUESTION)).toBeNull();

    await press('Undo');
    expect(screen.getByText(QUESTION)).toBeOnTheScreen();
    await press('A little');
    expect(await screen.findByText(CORRECTION_APPLIED)).toBeOnTheScreen();
    expect(api.revise).toHaveBeenLastCalledWith(SAMPLE.items, `${QUESTION} A little`);
  });

  it('is called the earlier one below the reason why the next one failed, and can still be undone', async () => {
    const { api } = await openApp();
    await searchBanana();
    const first = await correct(api);
    await act(async () => first.resolve(analysis([TURKEY])));
    expect(await screen.findByText(CORRECTION_APPLIED)).toBeOnTheScreen();

    const second = await correct(api);
    await act(async () => second.reject(new MealApiError('offline', OFFLINE)));
    expect(await screen.findByText(OFFLINE)).toBeOnTheScreen();
    // “Correction applied” would read as if the one that failed had worked.
    expect(screen.queryByText(CORRECTION_APPLIED)).toBeNull();
    expect(screen.getByText('Earlier correction applied')).toBeOnTheScreen();

    await press('Undo');
    expect(screen.getByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();
    expect(screen.queryByText('Earlier correction applied')).toBeNull();
  });
});

// The notices appear without a sound, at the top of a long screen. The app says how the wait ended,
// in one sentence, and does so on an iPhone and on Android alike. So these tests run twice: `pnpm test`
// builds the app for an iPhone first and then, for a few files such as this one, for Android.
describe('what a screen reader is told when a wait is over', () => {
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');

  beforeEach(() => {
    announce.mockClear();
  });

  it('how many foods there are to check', async () => {
    const { api } = await openApp();
    const answer = await describeMeal(api);
    expect(announce).not.toHaveBeenCalled();

    // The sample notice and the question arrive with the foods. Neither adds a sentence of its own.
    await act(async () => answer.resolve(SAMPLE));
    expect(await screen.findByText(SAMPLE_RESULT)).toBeOnTheScreen();
    expect(screen.getByText(QUESTION)).toBeOnTheScreen();
    expect(announce.mock.calls).toEqual([['2\u00a0foods in this meal. Please check.']]);
  });

  it('how many foods were added to a meal that had some already', async () => {
    const { api } = await openApp(undefined, '/', [meal('lunch', { day: TODAY })]);
    await press(/^Meal lunch/);
    await press('Add another food');
    const answer = await describeMore(api);
    expect(announce).not.toHaveBeenCalled();

    await act(async () => answer.resolve(analysis([RICE, CHICKEN])));
    expect(await screen.findByText('2 foods added to your meal')).toBeOnTheScreen();
    expect(announce.mock.calls).toEqual([['2\u00a0foods added to your meal. Please check.']]);
  });

  it('why the analysis failed', async () => {
    const { api } = await openApp();
    const answer = await describeMeal(api);

    await act(async () => answer.reject(new MealApiError('offline', OFFLINE)));
    expect(await screen.findByText(OFFLINE)).toBeOnTheScreen();
    expect(announce.mock.calls).toEqual([[OFFLINE]]);
  });

  it('that a correction was applied', async () => {
    const { api } = await openApp();
    await searchBanana();
    const answer = await correct(api);
    expect(announce).not.toHaveBeenCalled();

    await act(async () => answer.resolve(analysis([TURKEY])));
    expect(await screen.findByText(CORRECTION_APPLIED)).toBeOnTheScreen();
    expect(announce.mock.calls).toEqual([[CORRECTION_APPLIED]]);
  });

  it('why a correction failed', async () => {
    const { api } = await openApp();
    await searchBanana();
    const answer = await correct(api);

    await act(async () => answer.reject(new MealApiError('offline', OFFLINE)));
    expect(await screen.findByText(OFFLINE)).toBeOnTheScreen();
    expect(announce.mock.calls).toEqual([[OFFLINE]]);
  });

  // Letting go of a meal ends the wait as well, and nothing has arrived then.
  it.each(['analysis', 'correction'])('nothing when the meal is discarded while its %s is on the way', async (wait) => {
    const { api } = await openApp();
    if (wait === 'analysis') {
      await describeMeal(api);
    } else {
      await searchBanana();
      await correct(api);
    }
    await press('Discard meal');
    await press('Discard');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(announce).not.toHaveBeenCalled();
  });

  it('nothing when a saved meal is deleted while it is being corrected', async () => {
    const { api } = await openApp(undefined, '/', [meal('lunch', { day: TODAY })]);
    await press(/^Meal lunch/);
    await correct(api);
    await press('Delete meal');
    await press('Delete');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(announce).not.toHaveBeenCalled();
  });

  it('by the app alone: no notice is in a live region, which would be read out as well', async () => {
    const { api } = await openApp();
    const described = await describeMeal(api);
    expect(isInLiveRegion(WORKING)).toBe(false);

    await act(async () => described.resolve(SAMPLE));
    expect(await screen.findByText(SAMPLE_RESULT)).toBeOnTheScreen();
    expect(isInLiveRegion(SAMPLE_RESULT)).toBe(false);
    expect(isInLiveRegion(QUESTION)).toBe(false);

    const corrected = await correct(api);
    await act(async () => corrected.resolve(analysis([RICE, TURKEY])));
    expect(await screen.findByText(CORRECTION_APPLIED)).toBeOnTheScreen();
    expect(isInLiveRegion(CORRECTION_APPLIED)).toBe(false);

    const failed = await correct(api);
    await act(async () => failed.reject(new MealApiError('offline', OFFLINE)));
    expect(await screen.findByText(OFFLINE)).toBeOnTheScreen();
    expect(isInLiveRegion(OFFLINE)).toBe(false);
  });
});

// Jest lays nothing out, so nothing is ever out of sight in a test. What these tests see is what the
// screen is asked to do.
/** One function for every scroll view there is in a test. */
const scrollTo = jest.spyOn(ScrollView.prototype as ScrollViewInstance, 'scrollTo');

describe('a correction from the bottom of the screen', () => {
  const putKeyboardAway = jest.spyOn(Keyboard, 'dismiss');

  beforeEach(() => {
    putKeyboardAway.mockClear();
    scrollTo.mockClear();
  });

  it('puts the keyboard away before it starts, and brings the notices at the top into view', async () => {
    const { api } = await openApp();
    await searchBanana();
    const answer = await correct(api);
    // The other way round, Android would take the cursor to the name of the meal, and the keyboard with it.
    expect(putKeyboardAway).toHaveBeenCalledTimes(1);
    expect(putKeyboardAway.mock.invocationCallOrder[0]).toBeLessThan(api.revise.mock.invocationCallOrder[0]!);
    expect(scrollTo.mock.calls).toEqual([[{ y: 0, animated: true }]]);

    // Whoever has gone somewhere else on the screen by the time of the answer is left there.
    await act(async () => answer.resolve(analysis([TURKEY])));
    expect(await screen.findByText(CORRECTION_APPLIED)).toBeOnTheScreen();
    await press('Undo');
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('brings its failure into view as well, wherever somebody has gone on the screen meanwhile', async () => {
    const { api } = await openApp();
    await searchBanana();
    const answer = await correct(api);
    scrollTo.mockClear();
    await act(async () => answer.reject(new MealApiError('offline', OFFLINE)));
    expect(await screen.findByText(OFFLINE)).toBeOnTheScreen();
    expect(scrollTo.mock.calls).toEqual([[{ y: 0, animated: true }]]);
  });

  it('jumps to the top for somebody who asked their phone for less motion', async () => {
    const { api } = await openApp();
    await searchBanana();
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValueOnce(true);
    const answer = await correct(api);
    expect(scrollTo.mock.calls).toEqual([[{ y: 0, animated: false }]]);

    await act(async () => answer.resolve(analysis([TURKEY])));
    expect(await screen.findByText(CORRECTION_APPLIED)).toBeOnTheScreen();
  });

  it('moves nothing while AI has to be allowed first, and brings the wait into view after a yes', async () => {
    const { api } = await openApp(ADULT);
    api.revise.mockReturnValue(deferred<MealDraft>().promise);
    await searchBanana();
    await type('Something not right?', 'There were two');
    await press('Fix it');
    expect(await screen.findByText('Let AI look at your food?')).toBeOnTheScreen();
    // Or the keyboard would be back, over the notices, once the question is answered.
    expect(putKeyboardAway).toHaveBeenCalledTimes(1);
    expect(scrollTo).not.toHaveBeenCalled();

    await press('Allow AI analysis');
    expect(await screen.findByText(CORRECTING)).toBeOnTheScreen();
    await waitFor(() => expect(scrollTo.mock.calls).toEqual([[{ y: 0, animated: true }]]));
  });
});

describe('two analyses, of which only the first one fails', () => {
  it('bring the failure into view, and leave somebody who is typing by the end of the second one alone', async () => {
    const { api } = await openApp();
    const first = await describeMeal(api);
    await goBack();
    const second = await describeMore(api);
    scrollTo.mockClear();
    await act(async () => first.reject(new MealApiError('no-food-found', 'No food found in this.')));
    expect(await screen.findByText('No food found in this.')).toBeOnTheScreen();
    expect(scrollTo.mock.calls).toEqual([[{ y: 0, animated: true }]]);

    await type('Meal name', 'Din');
    await act(async () => second.resolve(SAMPLE));
    expect(await screen.findByRole('button', { name: /^Rice, about/ })).toBeOnTheScreen();
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });
});

describe('a picture that is added from the bottom of the screen and cannot be read', () => {
  it('says so in view: the notice is at the top, and the way to add it is below all the foods', async () => {
    await openApp(undefined, '/', [meal('lunch', { day: TODAY })]);
    await press(/^Meal lunch/);
    await press('Add another food');
    scrollTo.mockClear();
    jest.spyOn(ImagePicker, 'launchImageLibraryAsync').mockRejectedValueOnce(new Error('The representation could not be loaded'));
    await press(/^Import a screenshot, photo or video/);
    expect(await screen.findByText('This picture or video could not be read. Try another one.')).toBeOnTheScreen();
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: true }));
  });
});
