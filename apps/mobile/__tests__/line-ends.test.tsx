import { addDays, toDay } from '@platewise/core';
import { screen } from '@testing-library/react-native';
import type { TestInstance } from 'test-renderer';
import type { DiaryMeal } from '@/data/meal-repository';
import type { Settings } from '@/data/settings-repository';
import { food, meal } from './support/fakes';
import { ADULT, choose, CONSENTED, goBack, openApp, press, type } from './support/open-app';

// Where a line may end, on a small phone or with large text. The tests have no layout, so they look at what decides it:
// the spaces inside a text, and whether its lines are balanced.

const TODAY = toDay(new Date());
const TARGET = { kcal: 2000, protein: 100, carbs: 250, fat: 67, fiber: 28, origin: 'manual' } as const;
const estimate = { low: 80, likely: 100, high: 130 };
const RICE = { ...food('rice', 'Rice', 665), grams: estimate, portions: [{ label: '1 cup', grams: 160 }] };
const LUNCH = meal('lunch', { day: TODAY, title: 'Lunch', origin: 'text', items: [RICE, food('peas', 'Peas'), food('fish', 'Fish')] });
const DIARY = [LUNCH, meal('snack', { day: TODAY, slot: 'snack', title: 'Banana bread' }), meal('old', { day: addDays(TODAY, -1), title: 'Banana split' })];

/** Letter for letter, with the no-break spaces that the queries of the testing library take for ordinary ones. */
const textOf = (view: TestInstance): string => view.children.map((child) => (typeof child === 'string' ? child : textOf(child))).join('');
const textsOnTheScreen = () => screen.root!.queryAll(({ type: element }) => element === 'Text').map(textOf);

describe('a number and its unit', () => {
  const APART = /\d (?:kcal|g|foods?|meals?|items?|portions?|days?|seconds?)\b/;
  const TOGETHER = /\d\u00a0(?:kcal|g|foods?|meals?|items?|portions?|days?|seconds?)\b/;

  type Place = { place: string; url: string; settings?: Partial<Settings>; diary?: DiaryMeal[]; open?: () => Promise<void>; shown: RegExp };
  const profile = { age: 34, sex: 'female', heightCm: 175, weightKg: 70, activity: 'light', goal: 'maintain' } as const;

  it.each<Place>([
    { place: 'the diary', url: '/', settings: { target: TARGET }, shown: /^2 meals logged$/ },
    { place: 'the search', url: '/search', open: () => type('Search foods', 'banana'), shown: /^1 banana \(126 g\) · 122 kcal$/ },
    { place: 'the hint of the search', url: '/search', diary: [], shown: /^Works offline/ },
    { place: 'the check screen', url: '/', open: () => press(/^Lunch, /), shown: /^Estimated range / },
    { place: 'Trends', url: '/trends', settings: { target: TARGET }, shown: /^Based on 1 of 6 days/ },
    { place: 'Trends with numbers hidden', url: '/trends', settings: { hideNumbers: true }, shown: /^You logged on 2 of 7 days/ },
    { place: 'the settings', url: '/settings', settings: { target: TARGET }, shown: /^2,000 kcal$/ },
    { place: 'a target of one’s own', url: '/target', settings: { target: TARGET }, shown: /^This also sets protein 100 g, / },
    { place: 'a suggested target', url: '/target', settings: { profile }, shown: /^Protein \d+ g, carbs \d+ g, fat \d+ g\./ },
  ])('are never on two lines in $place', async ({ url, settings, diary = DIARY, open, shown }) => {
    await openApp({ ...ADULT, ...settings }, url, diary);
    await open?.();
    expect((await screen.findAllByText(shown)).length).toBeGreaterThan(0);
    const texts = textsOnTheScreen();
    expect(texts.filter((text) => APART.test(text))).toEqual([]);
    expect(texts.filter((text) => TOGETHER.test(text)).length).toBeGreaterThan(0);
  });
});

describe('the last line of a short text', () => {
  const expectBalanced = async (text: string | RegExp) => expect(await screen.findByText(text)).toHaveProp('textBreakStrategy', 'balanced');

  it('is not a word on its own in the notes of Trends', async () => {
    await openApp(ADULT, '/trends', DIARY);
    await expectBalanced('Based on 1 of 6 days. Today and empty days are left out.');
  });

  it('is not a word on its own where Trends says when the average comes', async () => {
    await openApp(ADULT, '/trends', [LUNCH]);
    await expectBalanced('Your average appears tomorrow. Today is not over yet, so it is not counted.');
  });

  it('is not a word on its own in what Trends says with numbers hidden', async () => {
    await openApp({ ...ADULT, hideNumbers: true }, '/trends', DIARY);
    await expectBalanced('You logged on 2 of 7 days.');
    await choose('30 days');
    await expectBalanced('You logged on 2 of 30 days.');
  });

  it('is not a word on its own under the camera for barcodes', async () => {
    await openApp(ADULT, '/barcode');
    await expectBalanced('The number is looked up at Open Food Facts.');
  });

  it('is not a word on its own in the offer to go on with a meal', async () => {
    await openApp(ADULT);
    await press('Log food');
    await press(/^Search foods/);
    await type('Search foods', 'banana');
    await press(/^Banana, raw/);
    await screen.findByRole('button', { name: 'Add to diary' });
    await goBack();
    await goBack();
    await expectBalanced('Not saved yet. Tap to continue.');
  });

  it('is not a word on its own in the note that AI is off', async () => {
    await openApp(ADULT);
    await press('Log food');
    expect(textOf(await screen.findByText(/^AI is off until you allow it/))).toMatch(/ asked\u00a0first\.$/);
  });
});

// A field shows its example on one line and cuts off the rest. This many letters fit on a phone 360 wide with text at 130 % and
// on one 411 wide with text at twice its size.
describe('the example in an empty field', () => {
  const FITS = 28;

  it('can be read to its end in the search', async () => {
    await openApp(ADULT, '/search');
    expect((await screen.findByLabelText('Search foods')).props.placeholder.length).toBeLessThanOrEqual(FITS);
  });

  it('can be read to its end in the note for a picture', async () => {
    await openApp(CONSENTED, '/capture');
    expect((await screen.findByLabelText('Note, optional')).props.placeholder.length).toBeLessThanOrEqual(FITS);
  });
});
