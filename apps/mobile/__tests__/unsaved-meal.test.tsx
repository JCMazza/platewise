import { toDay } from '@platewise/core';
import { act, screen, waitFor } from '@testing-library/react-native';
import { MealApiError } from '@/services/meal-api';
import { analysis, deferred, food, meal, testServices } from './support/fakes';
import { ADULT, aMomentPasses, choose, goBack, openApp, openTab, press, reopenApp, type, waitUntilGone } from './support/open-app';

// A phone closes an app that is out of sight whenever it needs the room, and tells nobody. A meal that is not
// in the diary by then has to be there at the next start, and only for as long as it is still unsaved.

const TODAY = toDay(new Date());
const LUNCH = meal('lunch', { day: TODAY, title: 'Lunch box' });

const UNFINISHED = 'Unfinished meal, Not saved yet. Tap to continue.';
const UNSAVED_CHANGES = 'Unsaved changes, Tap to go on with “Lunch box”.';
const CLOSED_MEANWHILE = 'The app was closed before the answer came.';
const OFFLINE = 'Could not reach the server. Check your connection and try again.';

/** Puts a banana on the check screen, by way of the search. */
async function startMeal() {
  await press('Log food');
  await press(/^Search foods/);
  await type('Search foods', 'banana');
  await press(/^Banana, raw/);
  await screen.findByRole('button', { name: 'Add to diary' });
}

async function describeMeal(words: string) {
  await press('Log food');
  await press(/^Describe it/);
  await type('What did you have?', words);
  await press('Continue');
}

/** What was changed last is on its way to the database for a moment. */
async function closeAndOpen(app: Awaited<ReturnType<typeof openApp>>) {
  await aMomentPasses();
  return reopenApp(app);
}

describe('a meal that is not saved when the phone closes the app', () => {
  it('is offered by the diary at the next start, as it was, and is gone from there once it is saved', async () => {
    const app = await openApp(ADULT);
    await startMeal();
    await type('Meal name', 'Snack on the train');
    await choose('Dinner');

    const next = await closeAndOpen(app);
    await press(UNFINISHED);
    expect(await screen.findByLabelText('Meal name')).toHaveDisplayValue('Snack on the train');
    expect(screen.getByRole('button', { name: /^Banana, raw/ })).toBeOnTheScreen();
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await next.meals.all()).toMatchObject([{ day: TODAY, slot: 'dinner', title: 'Snack on the train', items: [{ name: 'Banana, raw' }] }]);

    await closeAndOpen(next);
    expect(await screen.findByRole('button', { name: /^Snack on the train/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
  });

  it('can still be analyzed when the answer had not come yet, with the same words', async () => {
    const app = await openApp();
    app.api.describe.mockReturnValue(deferred<never>().promise);
    await describeMeal('salmon with rice');
    expect(await screen.findByText('Working out what this is…')).toBeOnTheScreen();

    const next = await closeAndOpen(app);
    next.api.describe.mockResolvedValue(analysis([food('salmon', 'Salmon')]));
    await press(UNFINISHED);
    expect(await screen.findByText(CLOSED_MEANWHILE)).toBeOnTheScreen();
    // Nothing is sent again before somebody asks for it.
    expect(next.api.describe).not.toHaveBeenCalled();
    await press('Try again');
    expect(await screen.findByRole('button', { name: /^Salmon, about 100 g/ })).toBeOnTheScreen();
    expect(next.api.describe.mock.calls).toEqual([['salmon with rice']]);
  });

  it('keeps the picture that could not be sent, with its note, and the foods that were there', async () => {
    const { draft, api, database } = await testServices();
    api.scan.mockRejectedValue(new MealApiError('offline', OFFLINE));
    draft.getState().addItem(food('rice'), 'manual');
    await draft.getState().scan({ kind: 'screenshot', uri: 'file:///order.png' }, 'half of it');

    const next = await testServices({ database });
    expect(next.draft.getState()).toMatchObject({ canRetry: true, draft: { previewUri: 'file:///cache/preview.jpg', items: [{ id: 'rice' }] } });
    next.api.scan.mockResolvedValue(analysis([food('noodles')]));
    await next.draft.getState().retry();
    expect(next.media.prepare).toHaveBeenCalledWith({ kind: 'screenshot', uri: 'file:///order.png' });
    expect(next.api.scan).toHaveBeenCalledWith(expect.objectContaining({ kind: 'screenshot', note: 'half of it' }));
    expect(next.draft.getState()).toMatchObject({ canRetry: false, error: undefined, draft: { items: [{ id: 'rice' }, { id: 'noodles' }] } });
  });

  it('still has the name of the earlier meal it repeats, and only for as long as it has foods', async () => {
    const { draft, database } = await testServices();
    draft.getState().repeat(LUNCH);

    const next = await testServices({ database });
    const { items } = next.draft.getState().draft;
    expect(next.draft.getState().draft).toMatchObject({ title: 'Lunch box', items: [{ name: 'lunch-item' }] });
    next.draft.getState().removeItem(items[0]!.id);
    expect(next.draft.getState().draft).toMatchObject({ title: undefined, items: [] });
  });

  it('is still a change of the meal in the diary, and is saved as one', async () => {
    const app = await openApp(ADULT, '/', [LUNCH]);
    await press(/^Lunch box/);
    await press(/^lunch-item, about 100 g/);
    await press('10 grams more');

    const next = await closeAndOpen(app);
    await press(UNSAVED_CHANGES);
    await press('Save changes');
    await waitUntilGone('Save changes');
    expect(await next.meals.all()).toMatchObject([{ id: 'lunch', items: [{ id: 'lunch-item', grams: { likely: 110 } }] }]);
  });

  it('is in the diary once, and not offered again, when the app was closed just after it was saved', async () => {
    const app = await openApp(ADULT);
    await startMeal();
    // The meal is in the diary, which is still being read. Until that is done the check screen holds on to the meal.
    jest.spyOn(app.meals, 'forDays').mockReturnValue(new Promise(() => undefined));
    await press('Add to diary');
    await aMomentPasses();
    expect(await app.meals.all()).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Add to diary' })).toBeOnTheScreen();

    const next = await closeAndOpen(app);
    expect(await screen.findByRole('button', { name: /^Banana, raw/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
    expect(await next.meals.all()).toHaveLength(1);
  });

  it('goes on as a change of the meal in the diary when it was changed just after it was saved', async () => {
    const app = await openApp(ADULT);
    await startMeal();
    jest.spyOn(app.meals, 'forDays').mockReturnValue(new Promise(() => undefined));
    await press('Add to diary');
    await aMomentPasses();
    await type('Meal name', 'Second breakfast');

    const next = await closeAndOpen(app);
    await press('Unsaved changes, Tap to go on with “Second breakfast”.');
    await press('Save changes');
    await waitUntilGone('Save changes');
    expect(await next.meals.all()).toMatchObject([{ title: 'Second breakfast', items: [{ name: 'Banana, raw' }] }]);
  });

  it('keeps the words of a correction that were typed and not sent', async () => {
    const app = await openApp();
    await startMeal();
    app.draft.getState().setCorrection('It was only half');
    const next = await closeAndOpen(app);
    expect(next.draft.getState().correction).toBe('It was only half');
  });
});

describe('nothing of an unsaved meal comes back', () => {
  const kept = async ({ database }: Awaited<ReturnType<typeof openApp>>) => database.all("SELECT value FROM settings WHERE key = 'unsaved-meal'");

  it('after “Discard it”', async () => {
    const app = await openApp(ADULT, '/', [LUNCH]);
    await startMeal();
    await goBack();
    await goBack();
    await press(/^Lunch box/);
    await press('Discard it');
    await screen.findByRole('button', { name: 'Save changes' });

    await closeAndOpen(app);
    expect(await screen.findByRole('button', { name: /^Lunch box/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Unfinished meal|^Unsaved changes/ })).toBeNull();
    expect(await kept(app)).toEqual([]);
  });

  it('after “Delete everything”, not even with an answer that comes later', async () => {
    const app = await openApp();
    const answer = deferred<ReturnType<typeof analysis>>();
    app.api.describe.mockReturnValue(answer.promise);
    await describeMeal('salmon with rice');
    await goBack();
    await goBack();
    await aMomentPasses();
    expect(await kept(app)).toHaveLength(1);

    await openTab('Settings');
    await press(/^Delete all my data/);
    await press('Delete everything');
    await screen.findByLabelText('How old are you?');
    await act(async () => answer.resolve(analysis([food('salmon', 'Salmon')])));
    await aMomentPasses();
    expect(await kept(app)).toEqual([]);
    expect(app.draft.getState().draft.items).toEqual([]);
  });

  it('from a meal that was only looked at', async () => {
    const app = await openApp(ADULT, '/', [LUNCH]);
    await press(/^Lunch box/);
    await screen.findByRole('button', { name: 'Save changes' });
    await aMomentPasses();
    expect(await kept(app)).toEqual([]);
  });
});

describe('an unsaved meal that is damaged', () => {
  it.each(['{', '{"draft":{"day":"yesterday"}}'])('does not keep the app from starting: %s', async (value) => {
    const { database } = await testServices();
    await database.run("INSERT INTO settings (key, value) VALUES ('unsaved-meal', ?)", [value]);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { draft } = await testServices({ database });
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
    expect(draft.getState()).toMatchObject({ canRetry: false, draft: { items: [] } });
  });
});

describe('a phone that is full', () => {
  it('costs nothing of the meal while the app is open, and keeps it as soon as there is room again', async () => {
    const { draft, database } = await testServices();
    const run = jest.spyOn(database, 'run').mockRejectedValue(new Error('database or disk is full'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    draft.getState().addItem(food('rice'), 'manual');
    await waitFor(() => expect(warn).toHaveBeenCalled());
    expect(draft.getState().draft.items).toHaveLength(1);
    run.mockRestore();
    warn.mockRestore();

    draft.getState().addItem(food('beans'), 'manual');
    const next = await testServices({ database });
    expect(next.draft.getState().draft.items).toMatchObject([{ id: 'rice' }, { id: 'beans' }]);
  });
});
