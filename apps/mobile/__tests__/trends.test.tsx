import { addDays, toDay } from '@platewise/core';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { food, meal } from './support/fakes';
import { ADULT, choose, openApp, openTab, press, theNextDayBegins, type, waitUntilGone } from './support/open-app';

// Trends: the calories of each day as a bar, the average of the full days that have entries, and the
// way from a day of the chart to that day in the diary.
// Days are named the way the app names them (Today, Yesterday), never by a date written here.

const TODAY = toDay(new Date());
const TODAY_ONLY = [meal('today', { day: TODAY })];
const YESTERDAY_ONLY = [meal('yesterday', { day: addDays(TODAY, -1), items: [food('b', 'B', 250)] })];
const TEN_DAYS_AGO_ONLY = [meal('earlier', { day: addDays(TODAY, -10), items: [food('c', 'C', 300)] })];
/** 100 kcal today, 250 kcal yesterday and 300 kcal ten days ago. */
const DIARY = [...TODAY_ONLY, ...YESTERDAY_ONLY, ...TEN_DAYS_AGO_ONLY];

const TARGET = { kcal: 2000, protein: 100, carbs: 250, fat: 67, fiber: 28, origin: 'manual' } as const;

const SEVEN_DAYS = 'Based on 1 of 6 days. Today and empty days are left out.';
const THIRTY_DAYS = 'Based on 2 of 29 days. Today and empty days are left out.';
const NO_AVERAGE_YET = 'Your average appears tomorrow. Today is not over yet, so it is not counted.';

/** The bars of the chart. Each one is a button that says its day and what was logged on it. */
const bars = () => screen.getAllByRole('button', { name: /, (\S+ kcal|nothing logged)$/ });

describe('without entries', () => {
  it('says that there is nothing to show yet', async () => {
    await openApp(ADULT, '/trends');
    expect(await screen.findByText('Nothing to show yet')).toBeOnTheScreen();
    expect(screen.getByText('Your trends appear here once you have logged a meal in this period.')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: '7 days' })).toBeChecked();
    expect(screen.queryByText('Calories per day')).toBeNull();
  });

  it('counts a meal from before the week only in the longer period', async () => {
    await openApp(ADULT, '/trends', TEN_DAYS_AGO_ONLY);
    expect(await screen.findByText('Nothing to show yet')).toBeOnTheScreen();

    await choose('30 days');
    expect(await screen.findByText('Based on 1 of 29 days. Today and empty days are left out.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /, 300 kcal$/ })).toBeSelected();
    expect(screen.getByLabelText('300 kcal')).toBeOnTheScreen();
  });
});

describe('while today is the only day with entries', () => {
  it('there is a chart, and in place of the average it says when that comes and why', async () => {
    await openApp(ADULT, '/trends', TODAY_ONLY);
    expect(await screen.findByText('Today: 100 kcal')).toBeOnTheScreen();
    expect(bars()).toHaveLength(7);
    expect(screen.getByText('Daily average')).toBeOnTheScreen();
    expect(screen.getByText(NO_AVERAGE_YET)).toBeOnTheScreen();
    expect(screen.queryByLabelText('100 kcal')).toBeNull();
    expect(screen.queryByText(/^Based on /)).toBeNull();

    await choose('30 days');
    await waitFor(() => expect(bars()).toHaveLength(30));
    expect(screen.getByText('Today: 100 kcal')).toBeOnTheScreen();
    expect(screen.getByText(NO_AVERAGE_YET)).toBeOnTheScreen();
    expect(screen.queryByText(/^Based on /)).toBeNull();
  });

  it('the average is there the day after, as it says', async () => {
    await openApp(ADULT, '/trends', TODAY_ONLY);
    expect(await screen.findByText(NO_AVERAGE_YET)).toBeOnTheScreen();

    await theNextDayBegins();
    expect(await screen.findByText('Based on 1 of 6 days. Today and empty days are left out.')).toBeOnTheScreen();
    expect(screen.getByLabelText('100 kcal')).toBeOnTheScreen();
    expect(screen.queryByText(NO_AVERAGE_YET)).toBeNull();

    await choose('30 days');
    expect(await screen.findByText('Based on 1 of 29 days. Today and empty days are left out.')).toBeOnTheScreen();
    expect(screen.getByLabelText('100 kcal')).toBeOnTheScreen();
  });

  it('a longer period with older entries has an average already', async () => {
    await openApp(ADULT, '/trends', [...TODAY_ONLY, ...TEN_DAYS_AGO_ONLY]);
    expect(await screen.findByText(NO_AVERAGE_YET)).toBeOnTheScreen();

    await choose('30 days');
    expect(await screen.findByText('Based on 1 of 29 days. Today and empty days are left out.')).toBeOnTheScreen();
    expect(screen.getByLabelText('300 kcal')).toBeOnTheScreen();
    expect(screen.queryByText(NO_AVERAGE_YET)).toBeNull();
  });
});

describe('the last seven days', () => {
  it('show a bar for each day and the average of the full days with entries', async () => {
    await openApp(ADULT, '/trends', DIARY);
    expect(await screen.findByText('Calories per day')).toBeOnTheScreen();
    expect(bars()).toHaveLength(7);
    expect(screen.getByRole('button', { name: 'Today, 100 kcal' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Yesterday, 250 kcal' })).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: /, nothing logged$/ })).toHaveLength(5);

    // Yesterday alone: today is not over, and a day without entries is missing, not a day of 0 kcal.
    expect(screen.getByText('Daily average')).toBeOnTheScreen();
    expect(screen.getByLabelText('250 kcal')).toBeOnTheScreen();
    expect(screen.getByText(SEVEN_DAYS)).toBeOnTheScreen();
  });

  it('show the average on its way to the target when there is one', async () => {
    await openApp({ ...ADULT, target: TARGET }, '/trends', DIARY);
    expect(await screen.findByLabelText(/^250 kcal of about 2.000 kcal$/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Protein 5 g of 100 g')).toBeOnTheScreen();
    expect(screen.getByLabelText('Carbs 10 g of 250 g')).toBeOnTheScreen();
    expect(screen.getByLabelText('Fat 4 g of 67 g')).toBeOnTheScreen();
  });

  it('start on the latest day that has entries', async () => {
    await openApp(ADULT, '/trends', YESTERDAY_ONLY);
    expect(await screen.findByText('Yesterday: 250 kcal')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Yesterday, 250 kcal' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Today, nothing logged' })).not.toBeSelected();
  });
});

describe('thirty days', () => {
  it('show thirty bars and their own average, and seven days come back as they were', async () => {
    await openApp(ADULT, '/trends', DIARY);
    expect(await screen.findByText(SEVEN_DAYS)).toBeOnTheScreen();

    await choose('30 days');
    expect(await screen.findByText(THIRTY_DAYS)).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: '30 days' })).toBeChecked();
    expect(bars()).toHaveLength(30);
    expect(screen.getByRole('button', { name: /, 300 kcal$/ })).toBeOnTheScreen();
    // (250 + 300) / 2
    expect(screen.getByLabelText('275 kcal')).toBeOnTheScreen();

    await choose('7 days');
    expect(await screen.findByText(SEVEN_DAYS)).toBeOnTheScreen();
    expect(bars()).toHaveLength(7);
    expect(screen.getByLabelText('250 kcal')).toBeOnTheScreen();
  });

  // Right after the switch the seven days are still on the screen, until the thirty are read. The
  // sentence then has to be the one of the seven days, never their count next to the new length ("1 of 29").
  it('never pair the count of the other period with their own length', async () => {
    await openApp(ADULT, '/trends', DIARY);
    expect(await screen.findByText(SEVEN_DAYS)).toBeOnTheScreen();

    await choose('30 days');
    const rightAfterTheSwitch = screen.queryByText('Based on 1 of 29 days. Today and empty days are left out.');
    expect(await screen.findByText(THIRTY_DAYS)).toBeOnTheScreen();
    expect(rightAfterTheSwitch).toBeNull();
  });
});

describe('picking a day', () => {
  it('tells what was logged on it, also for a day without entries', async () => {
    await openApp(ADULT, '/trends', DIARY);
    expect(await screen.findByText('Today: 100 kcal')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Today, 100 kcal' })).toBeSelected();

    await press('Yesterday, 250 kcal');
    expect(screen.getByText('Yesterday: 250 kcal')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Yesterday, 250 kcal' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Today, 100 kcal' })).not.toBeSelected();

    await fireEvent.press(screen.getAllByRole('button', { name: /, nothing logged$/ })[0]!);
    expect(screen.getByText(/: nothing logged$/)).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: /, nothing logged$/, selected: true })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Yesterday, 250 kcal' })).not.toBeSelected();
  });
});

describe('opening the day that is picked', () => {
  it('shows that day in the diary', async () => {
    await openApp(ADULT, '/trends', DIARY);
    expect(await screen.findByText('Today: 100 kcal')).toBeOnTheScreen();

    await press('Yesterday, 250 kcal');
    await press('Open this day');
    expect(await screen.findByRole('button', { name: /^Meal yesterday, / })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Diary' })).toBeSelected();
    expect(screen.getByRole('button', { name: /^Yesterday, .+, has entries$/ })).toBeSelected();
  });

  it('reaches a day from before the week through the longer period', async () => {
    await openApp(ADULT, '/trends', TEN_DAYS_AGO_ONLY);
    await choose('30 days');
    expect(await screen.findByRole('button', { name: /, 300 kcal$/ })).toBeSelected();

    await press('Open this day');
    expect(await screen.findByRole('button', { name: /^Meal earlier, / })).toBeOnTheScreen();
    // The strip of the diary has gone to the week of that day, the only one in it with entries.
    expect(await screen.findByRole('button', { name: /, has entries$/ })).toBeSelected();
  });

  it('opens today as the day the diary follows, not as a date it would stay on', async () => {
    await openApp(ADULT, '/trends', DIARY);
    expect(await screen.findByText('Today: 100 kcal')).toBeOnTheScreen();

    await press('Open this day');
    expect(await screen.findByRole('button', { name: /^Meal today, / })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Today, .+, has entries$/ })).toBeSelected();

    await theNextDayBegins();
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Today, .+, nothing logged$/ })).toBeSelected();
  });

  it('tells a screen reader which day it leads to, because the button that was pressed is gone by then', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await openApp(ADULT, '/trends', DIARY);
    await press('Yesterday, 250 kcal');
    announce.mockClear();
    await press('Open this day');
    expect(await screen.findByRole('button', { name: /^Meal yesterday, / })).toBeOnTheScreen();
    expect(announce.mock.calls).toEqual([[expect.stringMatching(/^Yesterday, /)]]);

    // Also when the diary is on that day already: it is the first word about it on this way.
    await openTab('Trends');
    announce.mockClear();
    await press('Open this day');
    expect(await screen.findByRole('header', { name: 'Yesterday' })).toBeOnTheScreen();
    expect(announce.mock.calls).toEqual([[expect.stringMatching(/^Yesterday, /)]]);
  });

  it('leads to a day without entries as well, to log a meal there that was forgotten', async () => {
    const { draft } = await openApp(ADULT, '/trends', DIARY);
    expect(await screen.findByText('Today: 100 kcal')).toBeOnTheScreen();

    // The last of them is the day before yesterday.
    await fireEvent.press(screen.getAllByRole('button', { name: /, nothing logged$/ }).at(-1)!);
    expect(screen.getByText(/: nothing logged$/)).toBeOnTheScreen();
    await press('Open this day');
    expect(await screen.findByText('Nothing logged this day')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Diary' })).toBeSelected();

    await press('Log food');
    expect(await screen.findByRole('button', { name: /^Search foods/ })).toBeOnTheScreen();
    expect(draft.getState().draft.day).toBe(addDays(TODAY, -2));
  });
});

describe('with numbers hidden', () => {
  const HIDDEN = { ...ADULT, hideNumbers: true };

  // Without the chart no day is picked, so there is none to open. The diary has its own ways to an older day.
  it('there is no chart, and so no day to open', async () => {
    await openApp(HIDDEN, '/trends', DIARY);
    expect(await screen.findByText('You logged on 2 of 7 days.')).toBeOnTheScreen();
    expect(screen.queryByText('Calories per day')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open this day', includeHiddenElements: true })).toBeNull();
  });

  it('the sentence never pairs the count of one period with the length of the other', async () => {
    await openApp(HIDDEN, '/trends', DIARY);
    expect(await screen.findByText('You logged on 2 of 7 days.')).toBeOnTheScreen();

    await choose('30 days');
    const rightAfterTheSwitch = screen.queryByText('You logged on 2 of 30 days.');
    expect(await screen.findByText('You logged on 3 of 30 days.')).toBeOnTheScreen();
    expect(rightAfterTheSwitch).toBeNull();
  });
});

describe('after logging a meal', () => {
  async function logSoup() {
    await press('Log food');
    await press(/^Enter it yourself/);
    await type('Name', 'Soup');
    await type('Calories (kcal)', '150');
    await press('Add');
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: 'Soup, 150 kcal · 1 item' })).toBeOnTheScreen();
  }

  it('the chart includes it at once, and the average when the day is over', async () => {
    await openApp(ADULT, '/trends', YESTERDAY_ONLY);
    expect(await screen.findByText(SEVEN_DAYS)).toBeOnTheScreen();

    await logSoup();
    await openTab('Trends');
    expect(await screen.findByRole('button', { name: 'Today, 150 kcal' })).toBeSelected();
    expect(screen.getByLabelText('250 kcal')).toBeOnTheScreen();
    expect(screen.getByText(SEVEN_DAYS)).toBeOnTheScreen();

    await theNextDayBegins();
    expect(await screen.findByText('Based on 2 of 6 days. Today and empty days are left out.')).toBeOnTheScreen();
    // (150 + 250) / 2
    expect(screen.getByLabelText('200 kcal')).toBeOnTheScreen();
  });

  it('there is something to show, also when it is the first meal of all', async () => {
    await openApp(ADULT, '/trends');
    expect(await screen.findByText('Nothing to show yet')).toBeOnTheScreen();

    await logSoup();
    await openTab('Trends');
    expect(screen.queryByText('Nothing to show yet')).toBeNull();
    expect(await screen.findByText('Today: 150 kcal')).toBeOnTheScreen();
    expect(screen.getByText(NO_AVERAGE_YET)).toBeOnTheScreen();
  });
});
