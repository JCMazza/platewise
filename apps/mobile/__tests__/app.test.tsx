import { toDay } from '@platewise/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { Suspense } from 'react';
import type { DiaryMeal } from '@/data/meal-repository';
import { DEFAULT_SETTINGS, type Settings } from '@/data/settings-repository';
import { AppNavigator } from '@/navigation/app-navigator';
import { ServicesProvider } from '@/services/app-services';
import { analysis, food, meal, testServices } from './support/fakes';

jest.mock('expo-router/native-tabs', () => {
  // The native tab bar does not exist in Jest. Its screens do.
  const { Slot } = jest.requireActual('expo-router');
  const Nothing = () => null;
  const Trigger = Object.assign(Nothing, { Label: Nothing, Icon: Nothing });
  return { NativeTabs: Object.assign(() => <Slot />, { Trigger }) };
});

const ADULT: Partial<Settings> = { ageGate: 'adult' };
const CONSENTED: Partial<Settings> = { ...ADULT, aiConsent: { version: 1, at: '2026-12-23T00:00:00.000Z' } };

async function openApp(settings: Partial<Settings> = CONSENTED, initialUrl = '/', diary: DiaryMeal[] = []) {
  const fixture = await testServices();
  for (const entry of diary) await fixture.meals.save(entry);
  await fixture.settings.save({ ...DEFAULT_SETTINGS, ...settings });
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false, gcTime: Infinity } } });
  await client.prefetchQuery({ queryKey: ['settings'], queryFn: () => fixture.settings.load() });
  const Root = () => (
    <QueryClientProvider client={client}>
      <ServicesProvider services={fixture.services}>
        <Suspense fallback={null}>
          <AppNavigator />
        </Suspense>
      </ServicesProvider>
    </QueryClientProvider>
  );
  await renderRouter({ appDir: 'src/app', overrides: { _layout: Root } }, { initialUrl });
  return fixture;
}

// Rendering the whole app takes a while on a busy machine.
jest.setTimeout(20_000);

const press = async (name: string | RegExp) => {
  const [first] = await screen.findAllByRole('button', { name });
  await fireEvent.press(first!);
};

describe('first start', () => {
  it('asks for the age and then opens the diary', async () => {
    const { settings } = await openApp({});
    await fireEvent.changeText(await screen.findByLabelText('How old are you?'), '34');
    await press('Continue');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(await settings.load()).toMatchObject({ ageGate: 'adult' });
  });

  it('does not let minors in, also not later', async () => {
    const { settings } = await openApp({});
    await fireEvent.changeText(await screen.findByLabelText('How old are you?'), '17');
    await press('Continue');
    expect(await screen.findByText('Platewise is made for adults')).toBeOnTheScreen();
    expect(await settings.load()).toMatchObject({ ageGate: 'minor' });
    expect(screen.queryByText('Continue')).toBeNull();
  });
});

describe('logging', () => {
  it('describes a meal, corrects the amount and saves it', async () => {
    const { api, meals } = await openApp();
    api.describe.mockResolvedValue(analysis([food('rice', 'Rice', 130)]));
    await press('Log food');
    await press(/^Describe it/);
    await fireEvent.changeText(await screen.findByLabelText('What did you have?'), 'some rice');
    await press('Continue');
    await press(/^Rice, about 100 g/);
    await press('10 grams more');
    await press('Add to diary');
    expect(await screen.findByText('Curry')).toBeOnTheScreen();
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
    const { meals } = await openApp(ADULT);
    await press('Log food');
    await press(/^Search foods/);
    await fireEvent.changeText(await screen.findByLabelText('Search foods'), 'banana');
    await press(/^Banana/);
    await press('Add to diary');
    await waitFor(async () => expect(await meals.all()).toMatchObject([{ origin: 'search', items: [{ source: { kind: 'usda' } }] }]));
  });

  it('keeps typed values exactly', async () => {
    const { meals } = await openApp(ADULT);
    await press('Log food');
    await press(/^Enter it yourself/);
    await fireEvent.changeText(await screen.findByLabelText('Name'), 'Grandma’s pie');
    await fireEvent.changeText(screen.getByLabelText('Calories (kcal)'), '412');
    await press('Add');
    await press('Add to diary');
    await waitFor(async () => expect(await meals.all()).toMatchObject([{ items: [{ name: 'Grandma’s pie', per100g: { kcal: 412 } }] }]));
  });

  it('shows a failure with ways to go on', async () => {
    const { api } = await openApp(CONSENTED, '/describe');
    api.describe.mockRejectedValue(new Error('boom'));
    await fireEvent.changeText(await screen.findByLabelText('What did you have?'), 'rice');
    await press('Continue');
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add food yourself' })).toBeOnTheScreen();
  });
});

describe('hidden numbers', () => {
  it.each(['/', '/trends', '/settings'])('shows no calories on %s', async (route) => {
    const target = { kcal: 2000, protein: 100, carbs: 250, fat: 67, fiber: 28, origin: 'manual' } as const;
    await openApp({ ...ADULT, hideNumbers: true, target }, route, [meal('x', { day: toDay(new Date()) })]);
    expect(await screen.findByText(/Meal x|You logged on 1 of 7 days|Hide numbers/)).toBeOnTheScreen();
    expect(screen.queryByText(/kcal/)).toBeNull();
  });
});
