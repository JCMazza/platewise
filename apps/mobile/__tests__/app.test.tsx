import { toDay } from '@platewise/core';
import { screen } from '@testing-library/react-native';
import { analysis, food, meal } from './support/fakes';
import { ADULT, CONSENTED, openApp, press, reopenApp, type, waitUntilGone } from './support/open-app';

// The whole app in short: one test for each thing it promises. The journeys behind them have files
// of their own, named after what the user is doing (first-run, log-with-ai, check-meal and so on).

const TODAY = toDay(new Date());

describe('first start', () => {
  it('asks for the age and then opens the diary', async () => {
    const { settings } = await openApp({});
    await type('How old are you?', '34');
    await press('Continue');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(await settings.load()).toMatchObject({ ageGate: 'adult' });
  });

  it('does not let minors in, also not later', async () => {
    const first = await openApp({});
    await type('How old are you?', '17');
    await press('Continue');
    expect(await screen.findByText('Platewise is made for adults')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(await first.settings.load()).toMatchObject({ ageGate: 'minor' });

    await reopenApp(first);
    expect(await screen.findByText('Platewise is made for adults')).toBeOnTheScreen();
    expect(screen.queryByLabelText('How old are you?')).toBeNull();
  });
});

describe('logging', () => {
  it('describes a meal, corrects the amount and saves it', async () => {
    const { api, meals } = await openApp();
    api.describe.mockResolvedValue(analysis([food('rice', 'Rice', 130)]));
    await press('Log food');
    await press(/^Describe it/);
    await type('What did you have?', 'some rice');
    await press('Continue');
    await press(/^Rice, about 100 g/);
    await press('10 grams more');
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: 'Curry, 143 kcal · 1 item' })).toBeOnTheScreen();
    expect(api.describe).toHaveBeenCalledWith('some rice');
    expect(await meals.all()).toMatchObject([{ title: 'Curry', items: [{ name: 'Rice', grams: { low: 110, likely: 110, high: 110 } }] }]);
  });

  it('asks before the first use of AI, and works without it', async () => {
    const { api, settings } = await openApp(ADULT);
    await press('Log food');
    await press(/^Describe it/);
    expect(await screen.findByText('Let AI look at your food?')).toBeOnTheScreen();
    await press('Log without AI');
    expect(await screen.findByLabelText('Search foods')).toBeOnTheScreen();
    expect(api.describe).not.toHaveBeenCalled();
    expect((await settings.load()).aiConsent).toBeNull();
  });

  it('continues where the user was after consent', async () => {
    const { settings } = await openApp(ADULT);
    await press('Log food');
    await press(/^Describe it/);
    await press('Allow AI analysis');
    expect(await screen.findByLabelText('What did you have?')).toBeOnTheScreen();
    expect((await settings.load()).aiConsent).toMatchObject({ version: 1 });
  });

  it('finds a food offline', async () => {
    const { api, meals } = await openApp(ADULT);
    await press('Log food');
    await press(/^Search foods/);
    await type('Search foods', 'banana');
    await press(/^Banana/);
    await press('Add to diary');
    // Saved means: the check screen is gone and the diary shows the meal. Only then is the database read.
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: /^Banana.* · 1 item$/ })).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([{ origin: 'search', items: [{ source: { kind: 'usda' } }] }]);
    expect(api.describe).not.toHaveBeenCalled();
    expect(api.scan).not.toHaveBeenCalled();
  });

  it('keeps typed values exactly', async () => {
    const { meals } = await openApp(ADULT);
    await press('Log food');
    await press(/^Enter it yourself/);
    await type('Name', 'Grandma’s pie');
    await type('Calories (kcal)', '412');
    await press('Add');
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: 'Grandma’s pie, 412 kcal · 1 item' })).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([{ items: [{ name: 'Grandma’s pie', per100g: { kcal: 412 } }] }]);
  });

  it('shows a failure with ways to go on', async () => {
    const { api } = await openApp(CONSENTED, '/describe');
    api.describe.mockRejectedValue(new Error('boom'));
    await type('What did you have?', 'rice');
    await press('Continue');
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Search foods' })).toBeOnTheScreen();
    expect(screen.getByText('Something went wrong. Please try again.')).toBeOnTheScreen();
  });
});

describe('hidden numbers', () => {
  it.each(['/', '/trends', '/settings'])('shows no calories on %s', async (route) => {
    const target = { kcal: 2000, protein: 100, carbs: 250, fat: 67, fiber: 28, origin: 'manual' } as const;
    await openApp({ ...ADULT, hideNumbers: true, target }, route, [meal('x', { day: TODAY })]);
    expect(await screen.findByText(/Meal x|You logged on 1 of 7 days|Hide numbers/)).toBeOnTheScreen();
    expect(screen.queryByText(/kcal/)).toBeNull();
  });
});
