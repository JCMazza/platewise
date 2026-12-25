import { addDays, toDay } from '@platewise/core';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { ComponentType } from 'react';
import { SqliteMealRepository, type DiaryMeal } from '@/data/meal-repository';
import { deferred, food, meal } from './support/fakes';
import { ADULT, aMomentPasses, goBack, openApp, press, type, waitUntilGone } from './support/open-app';

// What a screen shows for a moment only, on its way in or out. It is gone before a test can look, but
// people see it, because the screen slides for a third of a second. So the parts that did flash up write
// down everything they were asked to show, and which screen was on top at the time.

const mockDrawn: { words: string; onTop: string }[] = [];
type MockTitled = ComponentType<{ title: string; text?: string }>;

function mockWritesDown(Part: MockTitled) {
  const { usePathname } = jest.requireActual<typeof import('expo-router')>('expo-router');
  return function WritesDown(props: { title: string; text?: string }) {
    const onTop = usePathname();
    for (const words of [props.title, props.text]) if (words) mockDrawn.push({ words, onTop });
    return <Part {...props} />;
  };
}

jest.mock('@/ui/layout', () => {
  const layout = jest.requireActual<Record<'EmptyState' | 'ListRow', MockTitled>>('@/ui/layout');
  return { ...layout, EmptyState: mockWritesDown(layout.EmptyState), ListRow: mockWritesDown(layout.ListRow) };
});
jest.mock('@/features/draft/draft-row', () => {
  const draftRow = jest.requireActual<Record<'DraftRow', MockTitled>>('@/features/draft/draft-row');
  return { ...draftRow, DraftRow: mockWritesDown(draftRow.DraftRow) };
});

const drawn = () => mockDrawn.map(({ words }) => words);
/** What the diary has shown while it was in view. */
const inView = () => mockDrawn.filter(({ onTop }) => onTop === '/').map(({ words }) => words);

const TODAY = toDay(new Date());
const YESTERDAY = addDays(TODAY, -1);
const LUNCH = meal('lunch', { day: TODAY, title: 'Lunch', items: [food('rice', 'Rice', 130)] });
const IN_DIARY = 'Lunch, about 130 kcal · 1 item';

const EMPTY_CHECK_SCREEN = 'No food here yet';
const EMPTY_DIARY = /^Nothing logged/;
const UNFINISHED = 'Unfinished meal';
const ADDING = /^Adding to/;

/** Puts a banana from the search on the check screen: a meal that is not in the diary yet. */
async function startMeal() {
  const fixture = await openApp(ADULT);
  await press('Log food');
  await press(/^Search foods/);
  await type('Search foods', 'banana');
  await press(/^Banana, raw/);
  await screen.findByRole('button', { name: 'Add to diary' });
  return fixture;
}

/** Opens the lunch of the diary on the check screen. */
async function openLunch() {
  const fixture = await openApp(ADULT, '/', [LUNCH]);
  await press(IN_DIARY);
  await screen.findByRole('button', { name: 'Save changes' });
  return fixture;
}

beforeEach(() => {
  mockDrawn.length = 0;
});

describe('the check screen on its way out', () => {
  it('has something to say when it is empty, which these tests would see', async () => {
    await openApp(ADULT, '/review');
    expect(await screen.findByText(EMPTY_CHECK_SCREEN)).toBeOnTheScreen();
    expect(drawn()).toContain(EMPTY_CHECK_SCREEN);
  });

  it.each([
    ['added to the diary', startMeal, ['Add to diary']],
    ['discarded', startMeal, ['Discard meal', 'Discard']],
    ['saved again', openLunch, ['Save changes']],
    ['deleted', openLunch, ['Delete meal', 'Delete']],
  ])('keeps showing the meal that was %s', async (_what, open, buttons) => {
    const { draft } = await open();
    for (const button of buttons) await press(button);
    await waitUntilGone(buttons[0]!);
    expect(await screen.findByRole('button', { name: 'Previous day' })).toBeOnTheScreen();
    expect(draft.getState().draft.items).toEqual([]);
    expect(drawn()).not.toContain(EMPTY_CHECK_SCREEN);
  });

  it('shows the meal of the store again when saving it failed', async () => {
    const { meals, draft } = await startMeal();
    jest.spyOn(meals, 'save').mockRejectedValueOnce(new Error('database or disk is full'));
    await press('Add to diary');
    expect(await screen.findByText('The meal could not be saved. Please try again.')).toBeOnTheScreen();

    await type('Meal name', 'Snack at work');
    expect(screen.getByLabelText('Meal name')).toHaveDisplayValue('Snack at work');
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: /^Snack at work, .* · 1 item$/ })).toBeOnTheScreen();
    expect(draft.getState().draft.items).toEqual([]);
  });

  it('shows the meal of the store again when deleting it failed', async () => {
    const { meals } = await openLunch();
    jest.spyOn(meals, 'delete').mockRejectedValueOnce(new Error('database is locked'));
    await press('Delete meal');
    await press('Delete');
    expect(await screen.findByText('Not everything was deleted')).toBeOnTheScreen();
    await press('OK');

    await type('Meal name', 'Late lunch');
    expect(screen.getByLabelText('Meal name')).toHaveDisplayValue('Late lunch');
    await press('Save changes');
    await waitUntilGone('Save changes');
    expect(await screen.findByRole('button', { name: 'Late lunch, about 130 kcal · 1 item' })).toBeOnTheScreen();
  });
});

describe('the diary, when a meal was saved', () => {
  it.each([
    ['today', TODAY, 0],
    ['the day before, which was not read yet', YESTERDAY, 1],
  ])('comes into view with the meal in it: %s', async (_which, day, daysEarlier) => {
    const { meals } = await startMeal();
    for (let step = 0; step < daysEarlier; step++) await press('A day earlier');

    // The diary is slow to read, as it is on an old phone.
    const slowly = deferred<void>();
    const read = meals.forDays.bind(meals);
    jest.spyOn(meals, 'forDays').mockImplementation(async (...days) => {
      await slowly.promise;
      return read(...days);
    });
    await press('Add to diary');
    await waitFor(() => expect(meals.forDays).toHaveBeenCalledWith(day, day));
    expect(screen).toHavePathname('/review');
    expect(screen.getByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add to diary' })).toBeBusy();

    mockDrawn.length = 0;
    await act(async () => slowly.resolve());
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: /^Banana, raw, .* · 1 item$/ })).toBeOnTheScreen();
    expect(inView()).toContain('Banana, raw');
    expect(inView()).not.toContainEqual(expect.stringMatching(EMPTY_DIARY));
  });

  it('has something to say when it is empty, which the tests above would see', async () => {
    await openApp(ADULT);
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(inView()).toContainEqual(expect.stringMatching(EMPTY_DIARY));
  });

  it('leaves somebody alone who went back while the meal was being saved', async () => {
    const { meals } = await startMeal();
    const written = deferred<void>();
    const save = meals.save.bind(meals);
    jest.spyOn(meals, 'save').mockImplementationOnce(async (entry: DiaryMeal) => {
      await written.promise;
      await save(entry);
    });
    await press('Add to diary');
    await goBack();
    await press(/^Enter it yourself/);
    expect(await screen.findByLabelText('Name')).toBeOnTheScreen();

    await act(async () => written.resolve());
    await waitFor(() => expect(meals.save).toHaveBeenCalledTimes(1));
    expect(screen).toHavePathname('/quick-add');
  });
});

describe('a day without meals', () => {
  const TO_SOMEBODY_NEW = /^Take a photo, import/;
  const WITH_EARLIER_MEALS = 'Log something you had before, or add something new.';
  const SOUP = meal('soup', { day: YESTERDAY, title: 'Soup' });

  /** Opens the app on a phone that answers like this when it is first asked for the earlier meals. */
  async function openWith(answer: () => Promise<DiaryMeal[]>) {
    const recent = jest.spyOn(SqliteMealRepository.prototype, 'recent').mockImplementationOnce(answer);
    try {
      await openApp(ADULT);
      expect(await screen.findByLabelText('0 kcal, 0 meals')).toBeOnTheScreen();
      expect(recent).toHaveBeenCalledTimes(1);
    } finally {
      recent.mockRestore();
    }
  }

  it('never speaks to somebody who has earlier meals as if there were none', async () => {
    await openApp(ADULT, '/', [SOUP]);
    expect(await screen.findByText(WITH_EARLIER_MEALS)).toBeOnTheScreen();
    expect(drawn()).not.toContainEqual(expect.stringMatching(TO_SOMEBODY_NEW));
  });

  it('has something to say to somebody new, which the test above would see', async () => {
    await openApp(ADULT);
    expect(await screen.findByText(TO_SOMEBODY_NEW)).toBeOnTheScreen();
    expect(drawn()).toContainEqual(expect.stringMatching(TO_SOMEBODY_NEW));
  });

  it('waits for the earlier meals and comes up with them in one go', async () => {
    const slowly = deferred<DiaryMeal[]>();
    await openWith(() => slowly.promise);
    await aMomentPasses();
    expect(screen.queryByText('Nothing logged yet')).toBeNull();

    await act(async () => slowly.resolve([SOUP]));
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.getByText(WITH_EARLIER_MEALS)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Soup' })).toBeOnTheScreen();
  });

  it('comes up without the earlier meals when they cannot be read', async () => {
    await openWith(async () => {
      throw new Error('disk I/O error');
    });
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.getByText(TO_SOMEBODY_NEW)).toBeOnTheScreen();
  });

  it('finds the earlier meals read already by a day with meals, and so does the screen that logs food', async () => {
    const { meals } = await openApp(ADULT, '/', [LUNCH, SOUP]);
    expect(await screen.findByRole('button', { name: IN_DIARY })).toBeOnTheScreen();
    await aMomentPasses();
    const recent = jest.spyOn(meals, 'recent');
    await press('Previous day');
    await press('Previous day');
    expect(await screen.findByText(WITH_EARLIER_MEALS)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Soup' })).toBeOnTheScreen();

    await press('Log food');
    await screen.findByRole('button', { name: /^Search foods/ });
    expect(screen.getByRole('button', { name: 'Soup' })).toBeOnTheScreen();
    expect(recent).not.toHaveBeenCalled();
  });

  it('does not offer the meal that was deleted a moment ago, also when the earlier meals take long to read', async () => {
    const { meals } = await openApp(ADULT, '/', [LUNCH, SOUP]);
    await press(IN_DIARY);
    await screen.findByRole('button', { name: 'Save changes' });
    const slowly = deferred<void>();
    const read = meals.recent.bind(meals);
    const recent = jest.spyOn(meals, 'recent').mockImplementation(async (...limits) => {
      await slowly.promise;
      return read(...limits);
    });
    await press('Delete meal');
    await press('Delete');
    await waitFor(() => expect(recent).toHaveBeenCalled());
    await aMomentPasses();
    // The check screen waits for them. Whoever does not wait finds the day as it was.
    expect(screen).toHavePathname('/review');
    await goBack();
    expect(await screen.findByRole('button', { name: IN_DIARY })).toBeOnTheScreen();
    expect(screen.queryByText('Nothing logged yet')).toBeNull();

    await act(async () => slowly.resolve());
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Soup' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Lunch' })).toBeNull();
  });
});

describe('the diary, when a meal is logged again from there', () => {
  it('does not offer to go on with the meal until somebody comes back without saving it', async () => {
    await openApp(ADULT, '/', [{ ...LUNCH, day: YESTERDAY }]);
    mockDrawn.length = 0;
    await press('Lunch');
    await screen.findByRole('button', { name: 'Add to diary' });
    expect(drawn()).toContain('Lunch');
    expect(inView()).not.toContain(UNFINISHED);

    await goBack();
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: /^Unfinished meal/ })).toBeOnTheScreen();

    // Someone who chooses to discard it has nothing to go on with, and the offer is gone at once.
    await press(/^Unfinished meal/);
    await press('Discard meal');
    await press('Discard');
    await waitUntilGone('Discard meal');
    expect(screen.queryByRole('button', { name: /^Unfinished meal/ })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Previous day' }));
    expect(await screen.findByRole('button', { name: IN_DIARY })).toBeOnTheScreen();
  });
});

describe('the ways to log food', () => {
  it('do not say on their way out that the next food goes into the meal that was picked there', async () => {
    await openApp(ADULT, '/', [{ ...LUNCH, day: YESTERDAY }]);
    await press('Log food');
    await screen.findByRole('button', { name: /^Search foods/ });
    await press('Lunch');
    await screen.findByRole('button', { name: 'Add to diary' });
    expect(drawn()).not.toContainEqual(expect.stringMatching(ADDING));

    // Opened from that meal they do say it, which is what the line above would see.
    await press('Add another food');
    expect(await screen.findByRole('button', { name: 'Adding to your meal, Lunch' })).toBeOnTheScreen();
    expect(drawn()).toContainEqual(expect.stringMatching(ADDING));
  });

  it('say nothing of a meal of the diary that was looked at before, when a new one is started', async () => {
    await openLunch();
    await goBack();
    await waitUntilGone('Save changes');
    await press('Log food');
    expect(await screen.findByRole('button', { name: /^Search foods/ })).toBeOnTheScreen();
    expect(drawn()).not.toContainEqual(expect.stringMatching(ADDING));
  });
});
