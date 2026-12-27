import { addDays, toDay } from '@platewise/core';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { meal } from './support/fakes';
import { ADULT, goBack, openApp, openTab, press } from './support/open-app';

// Getting around the app: what opens first, the tab bar, and the days of the diary.

const TODAY = toDay(new Date());
const YESTERDAY = addDays(TODAY, -1);
const TARGET = { kcal: 2000, protein: 100, carbs: 250, fat: 67, fiber: 28, origin: 'manual' } as const;

describe('before the age question', () => {
  it('opens on the welcome screen', async () => {
    await openApp({});
    expect(await screen.findByLabelText('How old are you?')).toBeOnTheScreen();
    expect(screen.queryByText(/^Last updated/)).toBeNull();
  });

  it('shows the welcome screen instead of any screen of the app', async () => {
    await openApp({}, '/settings');
    expect(await screen.findByLabelText('How old are you?')).toBeOnTheScreen();
    expect(screen.queryByText('Hide numbers')).toBeNull();
  });

  it('keeps the page with the open-source licences behind the question as well', async () => {
    await openApp({}, '/licenses');
    expect(await screen.findByLabelText('How old are you?')).toBeOnTheScreen();
    expect(screen.queryByText(/open-source/)).toBeNull();
  });

  it('opens the privacy notes from the welcome screen and comes back', async () => {
    await openApp({});
    await fireEvent.press(await screen.findByRole('link', { name: /Privacy$/ }));
    expect(await screen.findByText(/^Last updated/)).toBeOnTheScreen();
    await act(async () => router.back());
    expect(await screen.findByLabelText('How old are you?')).toBeOnTheScreen();
  });
});

describe('the tab bar', () => {
  it('moves between the diary, the trends and the settings', async () => {
    await openApp(ADULT);
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Diary' })).toBeSelected();

    await openTab('Trends');
    expect(await screen.findByText('Nothing to show yet')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Trends' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Diary' })).not.toBeSelected();

    await openTab('Settings');
    expect(await screen.findByText('Hide numbers')).toBeOnTheScreen();

    await openTab('Diary');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
  });

  it('logs food from every tab, and away from the diary for today', async () => {
    const { draft } = await openApp(ADULT);
    await fireEvent.press(await screen.findByRole('button', { name: /^Yesterday/ }));
    await openTab('Settings');
    await press('Log food');
    expect(await screen.findByRole('button', { name: /^Search foods/ })).toBeOnTheScreen();
    expect(draft.getState().draft.day).toBe(TODAY);
  });

  it('opens the privacy notes from the settings', async () => {
    await openApp(ADULT, '/settings');
    await press(/^Privacy/);
    expect(await screen.findByText(/^Last updated/)).toBeOnTheScreen();
  });
});

describe('a button that opens a screen', () => {
  it('opens it once, also when it is tapped twice in a row', async () => {
    await openApp(ADULT, '/settings');
    const row = await screen.findByRole('button', { name: /^Privacy/ });
    await fireEvent.press(row);
    await fireEvent.press(row);
    expect(await screen.findByText(/^Last updated/)).toBeOnTheScreen();

    await goBack();
    expect(await screen.findByText('Hide numbers')).toBeOnTheScreen();
    expect(screen.queryByText(/^Last updated/)).toBeNull();
  });
});

describe('the days of the diary', () => {
  /** The row of the meal in the diary. A day without meals offers it to log again, by its name alone. */
  const MEAL_Y = /^Meal y, /;

  it('jumps to a day of the week strip and back to today', async () => {
    await openApp(ADULT, '/', [meal('y', { day: YESTERDAY })]);
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: /^Yesterday, .+, has entries$/ }));
    expect(await screen.findByRole('button', { name: MEAL_Y })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Yesterday, .+, has entries$/ })).toBeSelected();

    await press('Today');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Today, .+, nothing logged$/ })).toBeSelected();
  });

  it('steps a day back and forward, and not into the future', async () => {
    await openApp(ADULT, '/', [meal('y', { day: YESTERDAY })]);
    expect(await screen.findByRole('button', { name: 'Next day' })).toBeDisabled();

    await press('Previous day');
    expect(await screen.findByRole('button', { name: MEAL_Y })).toBeOnTheScreen();
    await press('Next day');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
  });

  it('returns to today when the diary tab is pressed again', async () => {
    await openApp(ADULT, '/', [meal('y', { day: YESTERDAY })]);
    await press('Previous day');
    expect(await screen.findByRole('button', { name: MEAL_Y })).toBeOnTheScreen();
    await openTab('Diary');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
  });

  it('logs for the day that is shown', async () => {
    const { draft } = await openApp(ADULT);
    await fireEvent.press(await screen.findByRole('button', { name: /^Yesterday/ }));
    expect(await screen.findByText('Nothing logged this day')).toBeOnTheScreen();
    await press('Log food');
    expect(await screen.findByRole('button', { name: /^Search foods/ })).toBeOnTheScreen();
    expect(draft.getState().draft.day).toBe(YESTERDAY);
  });

  it('logs for the day that is shown from the tab bar too', async () => {
    // On a day with a meal the button of the tab bar is the only one with this name.
    const { draft } = await openApp(ADULT, '/', [meal('y', { day: YESTERDAY })]);
    await press('Previous day');
    expect(await screen.findByRole('button', { name: MEAL_Y })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Log food' }));
    expect(await screen.findByRole('button', { name: /^Search foods/ })).toBeOnTheScreen();
    expect(draft.getState().draft.day).toBe(YESTERDAY);
  });
});

describe('the summary of a day', () => {
  it('compares what was eaten with the target', async () => {
    await openApp({ ...ADULT, target: TARGET }, '/', [meal('x', { day: TODAY })]);
    expect(await screen.findByLabelText(/^100 kcal of about 2.000 kcal, 1 meal$/)).toBeOnTheScreen();
    // The ring is a picture of the sentence above, so screen readers skip it.
    expect(screen.getByText('5%', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Set a target' })).toBeNull();
  });

  it('offers a target without pushing one', async () => {
    await openApp(ADULT, '/', [meal('x', { day: TODAY })]);
    expect(await screen.findByLabelText('100 kcal, 1 meal')).toBeOnTheScreen();
    await press('Set a target');
    expect(await screen.findByText(/^Optional\./)).toBeOnTheScreen();
  });

  it('opens a meal for editing', async () => {
    const { draft } = await openApp(ADULT, '/', [meal('x', { day: TODAY })]);
    await press(/^Meal x/);
    expect(await screen.findByRole('button', { name: 'Save changes' })).toBeOnTheScreen();
    expect(draft.getState().draft.mealId).toBe('x');
  });
});
