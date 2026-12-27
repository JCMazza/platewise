import { addDays, toDay } from '@platewise/core';
import { screen, waitFor } from '@testing-library/react-native';
import { meal } from './support/fakes';
import { ADULT, comeBackAfter, flyTo, openApp, openTab, press, theNextDayBegins, type, waitUntilGone } from './support/open-app';

// The day the diary shows is kept above every screen, so that the check screen can set it when a
// meal is saved (check-meal has those tests). It must still not outlive the diary it belongs to.

const TODAY = toDay(new Date());
const YESTERDAY = addDays(TODAY, -1);

/** The day in the strip that is picked. */
const THIS_DAY = /^Today, /;
const THE_DAY_BEFORE = /^Yesterday, /;
/** The row of the meal in the diary. A day without meals offers it to log again, by its name alone. */
const MEAL_Y = /^Meal y, /;

/** Logs the first banana of the search, for the day the check screen opens on or for the day before that. */
async function logBanana({ dayEarlier = false } = {}) {
  await press('Log food');
  await press(/^Search foods/);
  await type('Search foods', 'banana');
  await press(/^Banana, raw/);
  await screen.findByRole('button', { name: 'Add to diary' });
  if (dayEarlier) await press('A day earlier');
  await press('Add to diary');
  await waitUntilGone('Add to diary');
}

describe('the day the diary shows', () => {
  it('is forgotten with everything else when all data is deleted', async () => {
    await openApp(ADULT, '/', [meal('y', { day: YESTERDAY })]);
    await press('Previous day');
    expect(await screen.findByRole('button', { name: MEAL_Y })).toBeOnTheScreen();

    await openTab('Settings');
    await press(/^Delete all my data/);
    await press('Delete everything');
    await type('How old are you?', '40');
    await press('Continue');
    // Whoever starts over starts on today, not on the day the diary was left on.
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Today, .+, nothing logged$/ })).toBeSelected();
  });

  it('is today again the next morning, so breakfast does not go to the day a meal was saved for the evening before', async () => {
    const { meals } = await openApp(ADULT);
    await logBanana({ dayEarlier: true });
    expect(await screen.findByRole('button', { name: THE_DAY_BEFORE })).toBeSelected();

    await theNextDayBegins();
    expect(await screen.findByRole('button', { name: THIS_DAY })).toBeSelected();
    await logBanana();
    expect(await screen.findByRole('button', { name: THIS_DAY })).toBeSelected();
    expect((await meals.all()).map(({ day }) => day).sort()).toEqual([YESTERDAY, addDays(TODAY, 1)]);
  });

  it('is the day of the next food as well, although the meal was started the evening before', async () => {
    const { draft } = await openApp(ADULT);
    await press('Log food');
    await screen.findByRole('button', { name: /^Search foods/ });
    expect(draft.getState().draft.day).toBe(TODAY);
    await theNextDayBegins();
    await waitFor(() => expect(draft.getState().draft.day).toBe(addDays(TODAY, 1)));
  });

  it('is the day it is where the phone is after a flight, without a restart, and saved meals keep theirs', async () => {
    const { draft, meals } = await openApp(ADULT, '/', [meal('y', { day: TODAY })]);
    expect(await screen.findByRole('button', { name: MEAL_Y })).toBeOnTheScreen();
    // Fourteen hours ahead of the world clock it is two in the morning of the next day by now.
    jest.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
    await flyTo('Pacific/Kiritimati');

    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: THIS_DAY })).toBeSelected();
    expect(screen.getByRole('button', { name: THE_DAY_BEFORE })).toHaveAccessibleName(/has entries$/);
    // The next meal is for that day and that time of day.
    expect(draft.getState().draft).toMatchObject({ day: addDays(TODAY, 1), slot: 'snack' });
    expect((await meals.all()).map(({ day }) => day)).toEqual([TODAY]);
  });

  it('is today again after a long break, and stays where it is over a short one', async () => {
    await openApp(ADULT, '/', [meal('y', { day: YESTERDAY })]);
    await press('Previous day');
    expect(await screen.findByRole('button', { name: MEAL_Y })).toBeOnTheScreen();

    await comeBackAfter(29);
    expect(screen.getByRole('button', { name: THE_DAY_BEFORE })).toBeSelected();
    // Each break counts for itself.
    await comeBackAfter(29);
    expect(screen.getByRole('button', { name: THE_DAY_BEFORE })).toBeSelected();

    await comeBackAfter(31);
    expect(await screen.findByRole('button', { name: THIS_DAY })).toBeSelected();
    expect(screen.getByText('Nothing logged yet')).toBeOnTheScreen();
  });
});
