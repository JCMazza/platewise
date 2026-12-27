import { toDay } from '@platewise/core';
import { fireEvent, screen } from '@testing-library/react-native';
import { meal } from './support/fakes';
import { ADULT, openApp, openTab, press, type, waitUntilGone } from './support/open-app';

// “Hide numbers” keeps the diary and takes the calories and macros away, on every screen and for
// screen readers too. Amounts in grams stay: they say how much was eaten, not what it counts for.

const TODAY = toDay(new Date());
const TARGET = { kcal: 2000, protein: 100, carbs: 250, fat: 67, fiber: 28, origin: 'manual' } as const;
const HIDDEN = { ...ADULT, hideNumbers: true, target: TARGET };
const DIARY = [meal('x', { day: TODAY })];

/** Neither the words on the screens nor what a screen reader says give a calorie or macro value away. */
function expectNoCaloriesOrMacros() {
  const everywhere = { includeHiddenElements: true };
  expect(screen.queryAllByText(/kcal/, everywhere)).toEqual([]);
  expect(screen.queryAllByLabelText(/kcal/, everywhere)).toEqual([]);
  expect(screen.queryAllByText(/^(Protein|Carbs|Fat)\b/, everywhere)).toEqual([]);
  expect(screen.queryAllByLabelText(/^(Protein|Carbs|Fat)\b/, everywhere)).toEqual([]);
  expect(screen.queryAllByText(/%$/, everywhere)).toEqual([]);
}

describe('with numbers hidden', () => {
  it('the diary lists the meals without calories, macros or the target', async () => {
    await openApp(HIDDEN, '/', DIARY);
    expect(await screen.findByRole('button', { name: 'Meal x, 1 item' })).toBeOnTheScreen();
    expect(screen.getByText('Lunch')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Set a target' })).toBeNull();
    expectNoCaloriesOrMacros();
  });

  it('the check screen keeps the amount of a food and drops its values', async () => {
    await openApp(HIDDEN, '/', DIARY);
    await press('Meal x, 1 item');
    expect(await screen.findByRole('button', { name: 'x-item, about 100 g' })).toBeOnTheScreen();
    expectNoCaloriesOrMacros();

    await press('x-item, about 100 g');
    expect(screen.getByLabelText('Amount (g)')).toHaveDisplayValue('100');
    expect(screen.queryByRole('button', { name: 'Change calories and macros' })).toBeNull();
    await press('10 grams more');
    expect(screen.getByRole('button', { name: 'x-item, 110 g' })).toBeOnTheScreen();
    expectNoCaloriesOrMacros();
  });

  it('the search says what one tap adds, without calories', async () => {
    await openApp(HIDDEN, '/', DIARY);
    await press('Log food');
    await press(/^Search foods/);
    await type('Search foods', 'banana');
    expect(await screen.findByRole('button', { name: 'Banana, raw, 1 banana (126 g)' })).toBeOnTheScreen();
    expectNoCaloriesOrMacros();
  });

  it('entering food yourself asks for a name only, and the meal is saved without values', async () => {
    const { meals } = await openApp(HIDDEN);
    await press('Log food');
    await press(/^Enter it yourself/);
    expect(await screen.findByText('Name what you had. The weight is optional.')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Calories (kcal)')).toBeNull();
    expect(screen.queryByLabelText('Protein (g), optional')).toBeNull();
    expect(screen.getByLabelText('Weight of the portion (g), optional')).toBeOnTheScreen();

    await type('Name', 'Herbal tea');
    await press('Add');
    expect(await screen.findByRole('button', { name: 'Herbal tea, 1 portion' })).toBeOnTheScreen();
    expectNoCaloriesOrMacros();

    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: 'Herbal tea, 1 item' })).toBeOnTheScreen();
    expectNoCaloriesOrMacros();
    expect(await meals.all()).toMatchObject([{ title: 'Herbal tea', items: [{ name: 'Herbal tea', per100g: { kcal: 0 } }] }]);
  });

  it('the trends say how often the diary was used, and nothing else', async () => {
    await openApp(HIDDEN, '/trends', DIARY);
    expect(await screen.findByText('You logged on 1 of 7 days.')).toBeOnTheScreen();
    expect(screen.queryByText('Calories per day')).toBeNull();
    // Neither the title of the average nor the sentence that says when there will be one.
    expect(screen.queryByText(/average/i)).toBeNull();
    expectNoCaloriesOrMacros();

    await fireEvent.press(screen.getByRole('radio', { name: '30 days' }));
    expect(await screen.findByText('You logged on 1 of 30 days.')).toBeOnTheScreen();
    expect(screen.queryByText(/average/i)).toBeNull();
    expectNoCaloriesOrMacros();
  });

  it('the settings say that a target is set, not which', async () => {
    await openApp(HIDDEN, '/settings', DIARY);
    expect(await screen.findByRole('button', { name: 'Daily target, On' })).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Hide numbers' })).toBeChecked();
    expectNoCaloriesOrMacros();
  });
});

describe('the switch in the settings', () => {
  it('takes the numbers away from the whole app, and brings them back', async () => {
    const { settings } = await openApp({ ...ADULT, target: TARGET }, '/', DIARY);
    expect(await screen.findByLabelText(/^100 kcal of about 2.000 kcal, 1 meal$/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Protein 5 g of 100 g')).toBeOnTheScreen();
    // While the numbers are shown, the check used in this file does find them.
    expect(expectNoCaloriesOrMacros).toThrow();

    await openTab('Settings');
    expect(await screen.findByRole('button', { name: /^Daily target, 2.000 kcal$/ })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('switch', { name: 'Hide numbers' }));
    expect(await screen.findByRole('switch', { name: 'Hide numbers', checked: true })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Daily target, On' })).toBeOnTheScreen();
    expect((await settings.load()).hideNumbers).toBe(true);

    await openTab('Diary');
    expect(await screen.findByRole('button', { name: 'Meal x, 1 item' })).toBeOnTheScreen();
    expectNoCaloriesOrMacros();

    await openTab('Settings');
    await fireEvent.press(await screen.findByRole('switch', { name: 'Hide numbers' }));
    expect(await screen.findByRole('switch', { name: 'Hide numbers', checked: false })).toBeOnTheScreen();
    expect((await settings.load()).hideNumbers).toBe(false);

    await openTab('Diary');
    expect(await screen.findByRole('button', { name: 'Meal x, about 100 kcal · 1 item' })).toBeOnTheScreen();
    expect(screen.getByLabelText(/^100 kcal of about 2.000 kcal, 1 meal$/)).toBeOnTheScreen();
    // The target was only out of sight.
    expect((await settings.load()).target).toMatchObject({ kcal: 2000 });
  });
});
