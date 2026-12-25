import { addDays, toDay } from '@platewise/core';
import { act, screen, waitFor } from '@testing-library/react-native';
import { analysis, deferred, food, meal } from './support/fakes';
import { ADULT, aMomentPasses, goBack, hold, openApp, press, pressAtOnce, pressTwiceAtOnce, type, waitUntilGone } from './support/open-app';

// A save or a delete takes a few milliseconds, or a second and more on a phone that is old, full or busy. Nobody
// waits for that: people press again, go back, or add something else. Nothing they do may be lost, and all of them end
// where they would expect to.

const TODAY = toDay(new Date());
const YESTERDAY = addDays(TODAY, -1);
const LUNCH = meal('lunch', { day: TODAY, title: 'Lunch', items: [food('rice', 'Rice', 130)] });

const BANANA = /^Banana, raw, 126 g/;
const BANANA_IN_DIARY = /^Banana, raw, .* · 1 item$/;
const LUNCH_IN_DIARY = 'Lunch, about 130 kcal · 1 item';
const NOT_SAVED = 'The meal could not be saved. Please try again.';
const EMPTY_CHECK_SCREEN = 'No food here yet';
/** The diary's offer to go on with a meal that was started and not saved, or with a saved one that was changed. */
const UNFINISHED = /^(Unfinished meal|Unsaved changes)/;

/** Finds a food by name, from any screen with a way to the search, and puts it on the check screen. */
async function pickFood(words: string, food: RegExp) {
  await press(/^Search foods/);
  await type('Search foods', words);
  await press(food);
}

/** Puts a banana on the check screen: a meal that is not in the diary yet. */
async function startMeal() {
  const fixture = await openApp(ADULT);
  await press('Log food');
  await pickFood('banana', /^Banana, raw/);
  await screen.findByRole('button', { name: 'Add to diary' });
  return fixture;
}

/** Opens the lunch of the diary on the check screen. */
async function openLunch() {
  const fixture = await openApp(ADULT, '/', [LUNCH]);
  await press(LUNCH_IN_DIARY);
  await screen.findByRole('button', { name: 'Save changes' });
  return fixture;
}

describe('the check screen after a save', () => {
  it('does not wait for the lists of earlier meals, which are not what comes into view', async () => {
    const { meals } = await startMeal();
    jest.spyOn(meals, 'recent').mockReturnValue(new Promise(() => undefined));
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(screen).toHavePathname('/');
    expect(await screen.findByRole('button', { name: BANANA_IN_DIARY })).toBeOnTheScreen();
  });

  it.each([
    ['Add to diary', startMeal, BANANA_IN_DIARY],
    ['Save changes', openLunch, LUNCH_IN_DIARY],
  ])('leads to the diary after two quick taps on “%s”, with the meal in it once', async (button, open, inDiary) => {
    const { meals } = await open();
    const save = jest.spyOn(meals, 'save');
    await pressTwiceAtOnce(button);
    await waitUntilGone(button);
    expect(screen).toHavePathname('/');
    expect(await screen.findByRole('button', { name: inDiary })).toBeOnTheScreen();
    expect(save).toHaveBeenCalledTimes(1);
    expect(await meals.all()).toHaveLength(1);
  });

  it('leads to the day that was picked just before it, however quickly', async () => {
    const { meals } = await startMeal();
    await pressAtOnce('A day earlier', 'Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByText('Yesterday')).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: BANANA_IN_DIARY })).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([{ day: YESTERDAY }]);
  });

  it('says after two quick taps, too, that the meal could not be saved', async () => {
    const { meals } = await startMeal();
    const save = jest.spyOn(meals, 'save').mockRejectedValueOnce(new Error('database or disk is full'));
    await pressTwiceAtOnce('Add to diary');
    expect(await screen.findByText(NOT_SAVED)).toBeOnTheScreen();
    expect(save).toHaveBeenCalledTimes(1);

    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: BANANA_IN_DIARY })).toBeOnTheScreen();
    expect(await meals.all()).toHaveLength(1);
  });
});

describe('going back during a save', () => {
  it('leads to a diary that offers nothing to go on with, and gets the meal', async () => {
    const fixture = await startMeal();
    const saving = hold(fixture, 'INSERT');
    await press('Add to diary');
    await goBack();
    await goBack();
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();

    await saving.letThrough();
    expect(await screen.findByRole('button', { name: BANANA_IN_DIARY })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
    expect(screen).toHavePathname('/');
  });

  it('and asking for something else has nothing to open once the meal is saved', async () => {
    const fixture = await startMeal();
    const saving = hold(fixture, 'INSERT');
    await press('Add to diary');
    await goBack();
    await goBack();
    await press('Log food');
    expect(await screen.findByText('You have an unfinished meal')).toBeOnTheScreen();

    await saving.letThrough();
    await press('Open it');
    await aMomentPasses();
    expect(screen).toHavePathname('/');
    expect(screen.queryByText(EMPTY_CHECK_SCREEN, { includeHiddenElements: true })).toBeNull();
    expect(await screen.findByRole('button', { name: BANANA_IN_DIARY })).toBeOnTheScreen();
  });

  it('leads to a diary that offers the meal once the save has failed, and the check screen says why', async () => {
    const fixture = await startMeal();
    const saving = hold(fixture, 'INSERT');
    await press('Add to diary');
    await goBack();
    await goBack();
    await screen.findByText('Nothing logged yet');

    await saving.letFail();
    await press(UNFINISHED);
    expect(await screen.findByText(NOT_SAVED)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: BANANA })).toBeOnTheScreen();
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: BANANA_IN_DIARY })).toBeOnTheScreen();
    expect(await fixture.meals.all()).toHaveLength(1);
  });

  it('of a meal that moves to another day leads to the day it is still on, and stays there', async () => {
    const fixture = await openLunch();
    await press('A day earlier');
    const saving = hold(fixture, 'INSERT');
    await press('Save changes');
    await goBack();
    expect(await screen.findByRole('button', { name: LUNCH_IN_DIARY })).toBeOnTheScreen();
    expect(screen.getByText('Today')).toBeOnTheScreen();

    await saving.letFail();
    expect(await screen.findByRole('button', { name: UNFINISHED })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: LUNCH_IN_DIARY })).toBeOnTheScreen();
    expect(screen.getByText('Today')).toBeOnTheScreen();
    expect(await fixture.meals.all()).toMatchObject([{ day: TODAY }]);
  });

  it('and to another day does not end on the day of the meal when it is saved', async () => {
    const fixture = await startMeal();
    const saving = hold(fixture, 'INSERT');
    await press('Add to diary');
    await goBack();
    await goBack();
    await press('Previous day');
    expect(await screen.findByText('Yesterday')).toBeOnTheScreen();

    await saving.letThrough();
    await waitFor(() => expect(fixture.draft.getState().draft.items).toEqual([]));
    await aMomentPasses();
    expect(screen.getByText('Yesterday')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: BANANA_IN_DIARY })).toBeNull();
  });

  it('and opening the meal again ends in the diary, not on an empty check screen', async () => {
    const fixture = await startMeal();
    const saving = hold(fixture, 'INSERT');
    await press('Add to diary');
    await goBack();
    await goBack();
    // Whatever becomes of the save, starting something else asks first.
    await press('Log food');
    await press('Open it');
    expect(await screen.findByRole('button', { name: BANANA })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add to diary' })).toBeBusy();

    await saving.letThrough();
    await waitUntilGone('Add to diary');
    expect(screen).toHavePathname('/');
    expect(screen.queryByText(EMPTY_CHECK_SCREEN, { includeHiddenElements: true })).toBeNull();
    expect(await screen.findByRole('button', { name: BANANA_IN_DIARY })).toBeOnTheScreen();
    expect(await fixture.meals.all()).toHaveLength(1);
  });

  it('and coming back once it is over ends in the diary as well, on the day of the meal', async () => {
    const fixture = await startMeal();
    await press('A day earlier');
    const saving = hold(fixture, 'INSERT');
    await press('Add to diary');
    await press('Add another food');
    expect(await screen.findByRole('button', { name: /^Enter it yourself/ })).toBeOnTheScreen();
    // As soon as the meal is saved, the next food is the first one of another meal.
    expect(screen.queryByText(/^Adding to/)).toBeNull();

    await saving.letThrough();
    await waitFor(() => expect(fixture.draft.getState().draft.items).toEqual([]));
    await aMomentPasses();
    expect(screen).toHavePathname('/add');
    await goBack();
    await waitUntilGone('Add to diary');
    expect(screen).toHavePathname('/');
    expect(await screen.findByText('Yesterday')).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: BANANA_IN_DIARY })).toBeOnTheScreen();
  });

  it('for a food that is picked once it is over goes on with the same day', async () => {
    const fixture = await openApp(ADULT);
    await press('Previous day');
    await press('Log food');
    await pickFood('banana', /^Banana, raw/);
    const saving = hold(fixture, 'INSERT');
    await press('Add to diary');
    await goBack();
    await saving.letThrough();
    await waitFor(() => expect(fixture.draft.getState().draft.items).toEqual([]));
    expect(screen).toHavePathname('/add');

    await pickFood('apple', /^Apple/);
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByText('Yesterday')).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: /^Apple.* · 1 item$/ })).toBeOnTheScreen();
    const saved = await fixture.meals.all();
    expect(saved.map(({ day, items }) => [items[0]?.name, day])).toEqual([
      ['Banana, raw', YESTERDAY],
      [expect.stringMatching(/^Apple/), YESTERDAY],
    ]);
  });

  it('for a food that is picked before it is over adds that to the meal', async () => {
    const fixture = await startMeal();
    const saving = hold(fixture, 'INSERT');
    await press('Add to diary');
    await goBack();
    await pickFood('apple', /^Apple/);
    expect(await screen.findByRole('button', { name: BANANA })).toBeOnTheScreen();

    await saving.letThrough();
    await press('Save changes');
    await waitUntilGone('Save changes');
    expect(await screen.findByRole('button', { name: / · 2 items$/ })).toBeOnTheScreen();
    expect(await fixture.meals.all()).toMatchObject([{ items: [{ name: 'Banana, raw' }, { name: expect.stringMatching(/^Apple/) }] }]);
  });
});

describe('what is changed on the check screen during a save', () => {
  it('shows at once, and is there afterwards when the save fails', async () => {
    const fixture = await openLunch();
    await press(/^Rice, about 100 g/);
    const saving = hold(fixture, 'INSERT');
    await press('Save changes');
    await type('Meal name', 'Lunch at work');
    expect(screen.getByLabelText('Meal name')).toHaveDisplayValue('Lunch at work');
    await type('Amount (g)', '250');
    expect(screen.getByLabelText('Amount (g)')).toHaveDisplayValue('250');
    await press('A day earlier');
    expect(screen.getByText('Yesterday')).toBeOnTheScreen();

    await saving.letFail();
    expect(await screen.findByText(NOT_SAVED)).toBeOnTheScreen();
    expect(fixture.draft.getState().draft).toMatchObject({ title: 'Lunch at work', day: YESTERDAY, items: [{ grams: { likely: 250 } }] });
    await press('Save changes');
    await waitUntilGone('Save changes');
    expect(await screen.findByText('Yesterday')).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: /^Lunch at work, / })).toBeOnTheScreen();
    expect(await fixture.meals.all()).toMatchObject([{ id: 'lunch', title: 'Lunch at work', day: YESTERDAY }]);
  });

  it('stays open as a change of the meal that is in the diary now', async () => {
    const fixture = await startMeal();
    const saving = hold(fixture, 'INSERT');
    await press('Add to diary');
    await type('Meal name', 'Second breakfast');
    await saving.letThrough();
    expect(await screen.findByRole('button', { name: 'Save changes' })).toBeEnabled();
    expect(await fixture.meals.all()).toMatchObject([{ title: 'Banana, raw' }]);

    // Whoever leaves it there is offered to go on with it, in the words for a meal that the diary has.
    await goBack();
    await goBack();
    expect(await screen.findByRole('button', { name: BANANA_IN_DIARY })).toBeOnTheScreen();
    await press('Unsaved changes, Tap to go on with “Second breakfast”.');
    await press('Save changes');
    await waitUntilGone('Save changes');
    expect(await screen.findByRole('button', { name: /^Second breakfast, .* · 1 item$/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
    expect(await fixture.meals.all()).toMatchObject([{ title: 'Second breakfast', items: [{ name: 'Banana, raw' }] }]);
  });

  it.each([
    ['a question that is skipped', () => press('Skip')],
    [
      'a name that is typed and taken out again',
      async () => {
        await type('Meal name', 'S');
        await type('Meal name', '');
      },
    ],
  ])('does not hold the screen back when it is nothing the diary would keep: %s', async (_what, change) => {
    const fixture = await openApp();
    fixture.api.describe.mockResolvedValue(
      analysis([food('rice', 'Rice', 130)], { title: '', clarification: { question: 'Was it fried?', options: ['Yes', 'No'] } }),
    );
    await press('Log food');
    await press(/^Describe it/);
    await type('What did you have?', 'rice');
    await press('Continue');
    expect(await screen.findByText('Was it fried?')).toBeOnTheScreen();
    const saving = hold(fixture, 'INSERT');
    await press('Add to diary');
    await change();

    await saving.letThrough();
    await waitUntilGone('Add to diary');
    expect(screen).toHavePathname('/');
    expect(await screen.findByRole('button', { name: 'Rice, about 130 kcal · 1 item' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
  });

  it('can leave nothing of the meal, which can then be deleted', async () => {
    const fixture = await startMeal();
    await press(BANANA);
    const saving = hold(fixture, 'INSERT');
    await press('Add to diary');
    await press('Remove');
    await saving.letThrough();
    await press('Delete meal');
    await press('Delete');
    await waitUntilGone('Delete meal');
    expect(screen).toHavePathname('/');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(await fixture.meals.all()).toEqual([]);
  });

  it('does not become a meal of its own while the diary is read, when the meal is in it already', async () => {
    const { meals, draft } = await startMeal();
    const slowly = deferred<void>();
    const read = meals.forDays.bind(meals);
    const reading = jest.spyOn(meals, 'forDays').mockImplementation(async (...days) => {
      await slowly.promise;
      return read(...days);
    });
    await press('Add to diary');
    await waitFor(() => expect(reading).toHaveBeenCalled());
    expect(await meals.all()).toHaveLength(1);
    await type('Meal name', 'Second breakfast');

    await act(async () => slowly.resolve());
    expect(await screen.findByRole('button', { name: 'Save changes' })).toBeEnabled();
    expect(draft.getState().draft).toMatchObject({ title: 'Second breakfast', mealId: (await meals.all())[0]?.id });
  });
});

describe('going back while a meal is being deleted', () => {
  /** Changes the lunch, deletes it and is back in the diary before that is done. */
  async function deleteLunchAndGoBack() {
    const fixture = await openLunch();
    await press('A little (5 g)');
    const deleting = hold(fixture, 'DELETE');
    await press('Delete meal');
    await press('Delete');
    await goBack();
    // The diary still lists it.
    expect(await screen.findByRole('button', { name: LUNCH_IN_DIARY })).toBeOnTheScreen();
    return { ...fixture, ...deleting };
  }

  it('leads to a diary that does not offer to go on with its changes', async () => {
    const { letThrough } = await deleteLunchAndGoBack();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
    await letThrough();
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
  });

  it.each(['DELETE', 'VACUUM'] as const)('leads to a diary that offers them as soon as the delete has failed, to try again from there (%s)', async (step) => {
    const fixture = await openLunch();
    await press('A little (5 g)');
    const deleting = hold(fixture, step);
    await press('Delete meal');
    await press('Delete');
    await goBack();
    expect(await screen.findByRole('button', { name: 'Previous day' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();

    await deleting.letFail();
    expect(await screen.findByText('Not everything was deleted')).toBeOnTheScreen();
    await press('OK');
    await press('Unsaved changes, Tap to go on with “Lunch”.');
    await press('Delete meal');
    await press('Delete');
    await waitUntilGone('Delete meal');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
    expect(await fixture.meals.all()).toEqual([]);
  });

  it('and opening it again does not offer to save it, which would put it back without its picture', async () => {
    const fixture = await openApp(ADULT, '/', [{ ...LUNCH, photo: 'lunch.jpg' }]);
    await press(LUNCH_IN_DIARY);
    // It is out of the diary at once. What takes long in a large one is to take its words out of the file as well.
    const cleaning = hold(fixture, 'VACUUM');
    await press('Delete meal');
    await press('Delete');
    await waitFor(() => expect(fixture.media.deletePhoto).toHaveBeenCalledWith('lunch.jpg'));
    await goBack();
    await press(LUNCH_IN_DIARY);
    expect(await screen.findByRole('button', { name: 'Delete meal' })).toBeBusy();
    await type('Meal name', 'Lunch at work');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();

    await cleaning.letThrough();
    await waitUntilGone('Save changes');
    expect(screen).toHavePathname('/');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(await fixture.meals.all()).toEqual([]);
  });

  it('and opening it again ends in the diary, not on an empty check screen', async () => {
    const { letThrough, meals } = await deleteLunchAndGoBack();
    await press(LUNCH_IN_DIARY);
    // It is not asked about as an unfinished meal.
    expect(await screen.findByRole('button', { name: 'Save changes' })).toBeOnTheScreen();

    await letThrough();
    await waitUntilGone('Save changes');
    expect(screen).toHavePathname('/');
    expect(screen.queryByText(EMPTY_CHECK_SCREEN, { includeHiddenElements: true })).toBeNull();
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(await meals.all()).toEqual([]);
  });
});
