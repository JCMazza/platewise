import { addDays, toDay, type MealDraft } from '@platewise/core';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { palettes, space } from '@/ui/theme';
import { analysis, deferred, food, meal } from './support/fakes';
import { ADULT, aMomentPasses, CONSENTED, goBack, openApp, openTab, press, type, waitUntilGone } from './support/open-app';

// A meal that was started and not saved, or a meal of the diary that was changed. The diary offers to
// continue it, nothing replaces it without asking first, and the ways to log food say that they add to it.

const TODAY = toDay(new Date());
const YESTERDAY = addDays(TODAY, -1);

const LUNCH = meal('lunch', { day: TODAY, title: 'Lunch box' });

const UNFINISHED = 'Unfinished meal, Not saved yet. Tap to continue.';
const QUESTION = 'You have an unfinished meal';
const UNSAVED_CHANGES = 'Unsaved changes, Tap to go on with “Lunch box”.';
const QUESTION_ABOUT_CHANGES = 'You have unsaved changes';

/** What the question offers, in the order it is shown. */
function answers(question = QUESTION) {
  let dialog = screen.getByText(question).parent;
  while (dialog && !dialog.props.accessibilityViewIsModal) dialog = dialog.parent;
  return within(dialog!)
    .getAllByRole('button')
    .map((button) => button.props.accessibilityLabel as string);
}

/** Puts a banana on the check screen. Below that are the ways to log food, and the diary. */
async function startMeal() {
  await press('Log food');
  await press(/^Search foods/);
  await type('Search foods', 'banana');
  await press(/^Banana, raw/);
  await screen.findByRole('button', { name: 'Add to diary' });
}

/** Puts a banana on the check screen and walks back to the diary without saving. */
async function leaveMealUnsaved() {
  await startMeal();
  await goBack();
  await goBack();
  await screen.findByRole('button', { name: UNFINISHED });
}

/** A tap that still reaches the tab bar while another screen slides in over it. */
async function pressLogFoodLate() {
  await fireEvent.press(screen.getAllByRole('button', { name: 'Log food', includeHiddenElements: true }).at(-1)!);
}

/** Adds 10 g to the lunch of the diary and walks back without saving. */
async function leaveLunchChanged() {
  await press(/^Lunch box/);
  await press(/^lunch-item, about 100 g/);
  await press('10 grams more');
  await goBack();
  await screen.findByRole('button', { name: /^Unsaved changes/ });
}

/** The phone reports that another screen has slid all the way over this one. */
async function isCovered(route: '(tabs)' | 'add') {
  const [covered] = screen.container.queryAll(({ type, props }) => type === 'RNSScreen' && String(props.screenId).startsWith(route));
  await act(async () => covered!.props.onDisappear());
}

describe('leaving the check screen with a meal that is not saved', () => {
  it('lets the diary offer to continue, and saving ends that', async () => {
    const { meals } = await openApp(ADULT);
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();

    await leaveMealUnsaved();
    expect(await meals.all()).toEqual([]);

    await press(UNFINISHED);
    expect(await screen.findByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: /^Banana, raw, .* · 1 item$/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
    expect(await meals.all()).toHaveLength(1);
  });

  it('makes the offer a button up to its edge, not just where its words are', async () => {
    await openApp(ADULT);
    await leaveMealUnsaved();
    expect(await screen.findByRole('button', { name: UNFINISHED })).toHaveStyle({ backgroundColor: palettes.light.primarySoft, padding: space.lg });
  });

  it('shows the offer on every day of the diary', async () => {
    await openApp(ADULT);
    await leaveMealUnsaved();
    await press('Previous day');
    expect(await screen.findByText('Nothing logged this day')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: UNFINISHED })).toBeOnTheScreen();
  });
});

describe('the offer, while another screen covers the diary', () => {
  const offer = () => screen.queryByRole('button', { name: UNFINISHED, includeHiddenElements: true });

  it('is in place before somebody comes back, so that nothing moves in the diary while they swipe', async () => {
    await openApp(ADULT, '/', [meal('porridge', { day: YESTERDAY, title: 'Porridge' })]);
    await press('Porridge');
    await screen.findByRole('button', { name: 'Add to diary' });
    // The diary is still in view beside the check screen, which slides in.
    expect(offer()).toBeNull();
    await isCovered('(tabs)');
    expect(offer()).toBeOnTheScreen();

    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: /^Porridge, about/ })).toBeOnTheScreen();
    expect(offer()).toBeNull();
  });

  it('waits each time until the diary is covered', async () => {
    await openApp(ADULT, '/', [meal('porridge', { day: YESTERDAY, title: 'Porridge' })]);
    const startAndDiscard = async () => {
      await press('Porridge');
      await screen.findByRole('button', { name: 'Add to diary' });
      expect(offer()).toBeNull();
      await isCovered('(tabs)');
      expect(offer()).toBeOnTheScreen();
      await press('Discard meal');
      await press('Discard');
      await waitUntilGone('Add to diary');
      expect(offer()).toBeNull();
    };
    await startAndDiscard();
    await startAndDiscard();
  });
});

describe('starting something else', () => {
  it('asks first, and “Keep it” changes nothing', async () => {
    const { draft } = await openApp(ADULT);
    await leaveMealUnsaved();

    await press('Log food');
    expect(await screen.findByText(QUESTION)).toBeOnTheScreen();
    expect(screen.getByText('Starting something else discards it.')).toBeOnTheScreen();

    await press('Keep it');
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(screen.getByRole('button', { name: UNFINISHED })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Diary' })).toBeSelected();
    expect(draft.getState().draft.items).toMatchObject([{ name: 'Banana, raw' }]);
  });

  it('starts a new meal on “Discard it”', async () => {
    const { draft } = await openApp(ADULT);
    await leaveMealUnsaved();

    await press('Log food');
    await press('Discard it');
    expect(await screen.findByRole('button', { name: /^Search foods/ })).toBeOnTheScreen();
    expect(draft.getState().draft.items).toEqual([]);

    await goBack();
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
  });

  it('asks before a saved meal is opened', async () => {
    const { draft } = await openApp(ADULT, '/', [LUNCH]);
    await leaveMealUnsaved();

    await press(/^Lunch box/);
    expect(await screen.findByText(QUESTION)).toBeOnTheScreen();
    await press('Keep it');
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    expect(draft.getState().draft.mealId).toBeUndefined();

    await press(/^Lunch box/);
    await press('Discard it');
    expect(await screen.findByRole('button', { name: 'Save changes' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Banana/ })).toBeNull();
    expect(draft.getState().draft.mealId).toBe('lunch');
  });

  it('asks before an earlier meal is logged again', async () => {
    const { draft } = await openApp(ADULT, '/', [meal('porridge', { day: YESTERDAY, title: 'Porridge', items: [food('oats', 'Oats', 380)] })]);
    await leaveMealUnsaved();

    await press('Porridge');
    expect(await screen.findByText(QUESTION)).toBeOnTheScreen();
    await press('Discard it');
    expect(await screen.findByRole('button', { name: /^Oats, about 100 g/ })).toBeOnTheScreen();
    expect(screen.getByText('1 item')).toBeOnTheScreen();
    expect(draft.getState().draft.items).toMatchObject([{ name: 'Oats' }]);
  });
});

describe('going on with the unfinished meal instead', () => {
  it('is the first answer and the one that stands out, and “Open it” shows the meal to check', async () => {
    const { draft } = await openApp(ADULT);
    await leaveMealUnsaved();

    await press('Log food');
    expect(await screen.findByText(QUESTION)).toBeOnTheScreen();
    expect(answers()).toEqual(['Open it', 'Discard it', 'Keep it']);
    expect(screen.getByRole('button', { name: 'Open it' })).toHaveStyle({ backgroundColor: palettes.light.primary });
    expect(screen.getByRole('button', { name: 'Discard it' })).toHaveStyle({ backgroundColor: palettes.light.danger });

    await press('Open it');
    expect(await screen.findByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add to diary' })).toBeEnabled();
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(draft.getState().draft.items).toMatchObject([{ name: 'Banana, raw' }]);

    // One step back is the diary again, which still offers the meal.
    await goBack();
    expect(await screen.findByRole('button', { name: UNFINISHED })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Add to diary' })).toBeNull();
  });

  it('works from a tab that has no other way to the meal, and comes back to that tab', async () => {
    await openApp(ADULT);
    await leaveMealUnsaved();
    await openTab('Trends');
    expect(await screen.findByText('Nothing to show yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();

    await press('Log food');
    await press('Open it');
    expect(await screen.findByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();

    await goBack();
    await waitUntilGone('Add to diary');
    expect(screen.getByRole('button', { name: 'Trends' })).toBeSelected();
    expect(screen.getByText('Nothing to show yet')).toBeOnTheScreen();
  });

  it('shows the unfinished meal, not the saved one that was tapped', async () => {
    const { draft } = await openApp(ADULT, '/', [LUNCH]);
    await leaveMealUnsaved();

    await press(/^Lunch box/);
    await press('Open it');
    expect(await screen.findByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add to diary' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    expect(draft.getState().draft.mealId).toBeUndefined();
  });

  it('never puts a second check screen on top of one that is already open', async () => {
    await openApp(ADULT);
    await leaveMealUnsaved();
    await press(UNFINISHED);
    await screen.findByRole('button', { name: 'Add to diary' });

    await pressLogFoodLate();
    expect(await screen.findByText(QUESTION)).toBeOnTheScreen();
    await press('Open it');
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(screen.getByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();

    // Had there been two, one step back would only uncover the other one.
    await goBack();
    expect(await screen.findByRole('button', { name: UNFINISHED })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Add to diary' })).toBeNull();
  });

  it('opens the check screen in place of another screen that slid in over the tabs', async () => {
    await openApp(ADULT);
    await leaveMealUnsaved();
    await openTab('Settings');
    await press(/^Privacy/);
    await screen.findByText('In short');

    await pressLogFoodLate();
    expect(await screen.findByText(QUESTION)).toBeOnTheScreen();
    await press('Open it');
    expect(await screen.findByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();

    // One step back is the tab the question was asked on: the privacy notes made way.
    await goBack();
    await waitUntilGone('Add to diary');
    expect(screen.getByRole('button', { name: 'Settings' })).toBeSelected();
    expect(screen.queryByText('In short', { includeHiddenElements: true })).toBeNull();
  });
});

describe('“Log food”, while the check screen slides in over it', () => {
  /** The check screen sees that its meal is gone, and leaves for the diary when nothing else has been opened. */
  async function expectWaysToLogFood() {
    expect(await screen.findByRole('button', { name: /^Search foods/ })).toBeOnTheScreen();
    await aMomentPasses();
    expect(screen).toHavePathname('/add');
    expect(screen.getByRole('button', { name: /^Search foods/ })).toBeOnTheScreen();
  }

  it('opens the ways to log food, for the day of the diary', async () => {
    const { draft } = await openApp(ADULT, '/', [meal('lunch', { day: YESTERDAY, title: 'Lunch box' })]);
    await press('Previous day');
    await press(/^Lunch box, about/);
    await screen.findByRole('button', { name: 'Save changes' });
    await pressLogFoodLate();
    await expectWaysToLogFood();
    expect(draft.getState().draft).toMatchObject({ day: YESTERDAY, items: [] });
  });

  it('opens them after “Discard it” as well', async () => {
    await openApp(ADULT);
    await leaveMealUnsaved();
    await press(UNFINISHED);
    await screen.findByRole('button', { name: 'Add to diary' });
    await pressLogFoodLate();
    await press('Discard it');
    await expectWaysToLogFood();
  });
});

describe('what counts as unfinished', () => {
  it('is not a saved meal that was only looked at, but one that was changed', async () => {
    await openApp(ADULT, '/', [LUNCH]);
    await press(/^Lunch box/);
    await screen.findByRole('button', { name: 'Save changes' });
    await goBack();
    expect(await screen.findByRole('button', { name: /^Lunch box/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
    expect(screen.queryByRole('button', { name: UNSAVED_CHANGES })).toBeNull();

    await leaveLunchChanged();
    expect(screen.getByRole('button', { name: UNSAVED_CHANGES })).toBeOnTheScreen();
  });

  it('is a meal whose analysis is still on its way', async () => {
    const { api, meals } = await openApp(CONSENTED);
    const answer = deferred<MealDraft>();
    api.describe.mockReturnValue(answer.promise);
    await press('Log food');
    await press(/^Describe it/);
    await type('What did you have?', 'rice');
    await press('Continue');
    expect(await screen.findByText('Working out what this is…')).toBeOnTheScreen();

    await goBack();
    await goBack();
    expect(await screen.findByRole('button', { name: UNFINISHED })).toBeOnTheScreen();

    // The answer arrives while the diary is open, and the meal is there to continue.
    await act(async () => answer.resolve(analysis([food('rice', 'Rice', 130)])));
    await press(UNFINISHED);
    expect(await screen.findByRole('button', { name: /^Rice, about 100 g · 130 kcal/ })).toBeOnTheScreen();
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: 'Curry, about 130 kcal · 1 item' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
    expect(await meals.all()).toHaveLength(1);
  });
});

describe('a meal of the diary that was changed and left without saving', () => {
  const AS_SAVED = 'Lunch box, about 100 kcal · 1 item';

  it('is offered by its name, and not as a meal that is unfinished', async () => {
    await openApp(ADULT, '/', [LUNCH]);
    await leaveLunchChanged();
    expect(screen.queryByText('Unfinished meal')).toBeNull();
    expect(screen.getByRole('button', { name: AS_SAVED })).toBeOnTheScreen();

    await press(UNSAVED_CHANGES);
    expect(await screen.findByRole('button', { name: /^lunch-item, 110 g/ })).toBeOnTheScreen();
    await press('Save changes');
    await waitUntilGone('Save changes');
    expect(await screen.findByRole('button', { name: 'Lunch box, 110 kcal · 1 item' })).toBeOnTheScreen();
    expect(screen.queryByText('Unsaved changes')).toBeNull();
  });

  it('is asked about in words of its own: the diary keeps the meal', async () => {
    const { meals } = await openApp(ADULT, '/', [LUNCH]);
    await leaveLunchChanged();
    await press('Log food');
    expect(await screen.findByText(QUESTION_ABOUT_CHANGES)).toBeOnTheScreen();
    expect(screen.getByText('Starting something else discards them. Your diary keeps the meal as it was saved.')).toBeOnTheScreen();
    expect(answers(QUESTION_ABOUT_CHANGES)).toEqual(['Open the meal', 'Discard changes', 'Keep them']);
    expect(screen.getByRole('button', { name: 'Open the meal' })).toHaveStyle({ backgroundColor: palettes.light.primary });
    expect(screen.getByRole('button', { name: 'Discard changes' })).toHaveStyle({ backgroundColor: palettes.light.danger });

    await press('Keep them');
    expect(screen.queryByText(QUESTION_ABOUT_CHANGES)).toBeNull();
    await press(UNSAVED_CHANGES);
    expect(await screen.findByRole('button', { name: /^lunch-item, 110 g/ })).toBeOnTheScreen();
    await goBack();
    await waitUntilGone('Save changes');

    await press('Log food');
    await press('Open the meal');
    expect(await screen.findByRole('button', { name: /^lunch-item, 110 g/ })).toBeOnTheScreen();
    await goBack();
    await waitUntilGone('Save changes');

    await press('Log food');
    await press('Discard changes');
    expect(await screen.findByRole('button', { name: /^Search foods/ })).toBeOnTheScreen();
    await goBack();
    expect(await screen.findByRole('button', { name: AS_SAVED })).toBeOnTheScreen();
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    expect(await meals.all()).toMatchObject([{ id: 'lunch', items: [{ grams: { likely: 100 } }] }]);
  });

  it('goes by its foods while it has no name', async () => {
    await openApp(ADULT, '/', [LUNCH]);
    await press(/^Lunch box/);
    await type('Meal name', '');
    await goBack();
    expect(await screen.findByRole('button', { name: 'Unsaved changes, Tap to go on with “lunch-item”.' })).toBeOnTheScreen();
  });

  it('does not push the row out of shape with a long name, which a screen reader is told in full', async () => {
    const title = 'Lunch box with everything that was left over from the party, and a little more on top of it';
    await openApp(ADULT, '/', [{ ...LUNCH, title }]);
    await leaveLunchChanged();
    expect(screen.getByText(`Tap to go on with “${title}”.`)).toHaveProp('numberOfLines', 2);
    expect(screen.getByRole('button', { name: `Unsaved changes, Tap to go on with “${title}”.` })).toBeOnTheScreen();
  });
});

describe('the ways to log food, with a meal on the check screen', () => {
  const ADDING = 'Adding to your meal, Banana, raw';
  const row = () => screen.queryByRole('button', { name: /^Adding to/, includeHiddenElements: true });
  /** How many check screens lie on top of each other. */
  const checkScreens = () => screen.getAllByRole('button', { name: 'Add to diary', includeHiddenElements: true }).length;

  it('say that the next food goes into it, and lead back to it', async () => {
    await openApp(ADULT);
    await startMeal();
    await goBack();
    await press(ADDING);
    expect(await screen.findByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();
    expect(checkScreens()).toBe(1);

    await goBack();
    expect(await screen.findByRole('button', { name: UNFINISHED })).toBeOnTheScreen();
  });

  it('never lay a second check screen on the one they were opened from', async () => {
    await openApp(ADULT);
    await startMeal();
    await press('Add another food');
    await press(ADDING);
    expect(await screen.findByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();
    expect(checkScreens()).toBe(1);
  });

  it('name the foods on one line, however many there are', async () => {
    await openApp(ADULT);
    await startMeal();
    await press('Add another food');
    await press(/^Search foods/);
    await type('Search foods', 'banana baked');
    await press(/^Banana, baked/);
    await press('Add another food');
    expect(await screen.findByText('Banana, raw and Banana, baked')).toHaveProp('numberOfLines', 1);
  });

  it('say so of a meal of the diary as well, also when it was only looked at', async () => {
    await openApp(ADULT, '/', [LUNCH]);
    await press(/^Lunch box/);
    await press('Add another food');
    expect(await screen.findByRole('button', { name: 'Adding to a saved meal, Lunch box' })).toBeOnTheScreen();

    // And it is true.
    await press(/^Search foods/);
    await type('Search foods', 'banana');
    await press(/^Banana, raw/);
    expect(await screen.findByText('2 items')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeOnTheScreen();
  });

  it('have the row in place before somebody swipes back to them', async () => {
    await openApp(ADULT);
    await press('Log food');
    await press(/^Search foods/);
    await isCovered('add');
    expect(row()).toBeNull();
    await type('Search foods', 'banana');
    await press(/^Banana, raw/);
    await screen.findByRole('button', { name: 'Add to diary' });
    expect(row()).toBeOnTheScreen();
  });

  it('do not move while they are in view, when the foods of the meal arrive', async () => {
    const { api } = await openApp(CONSENTED);
    const answer = deferred<MealDraft>();
    api.describe.mockReturnValue(answer.promise);
    await press('Log food');
    await press(/^Describe it/);
    await type('What did you have?', 'rice');
    await press('Continue');
    expect(await screen.findByText('Working out what this is…')).toBeOnTheScreen();
    await goBack();
    await screen.findByRole('button', { name: /^Search foods/ });

    await act(async () => answer.resolve(analysis([food('rice', 'Rice', 130)])));
    await aMomentPasses();
    expect(row()).toBeNull();

    await press(/^Search foods/);
    await screen.findByLabelText('Search foods');
    await goBack();
    expect(await screen.findByRole('button', { name: 'Adding to your meal, Curry' })).toBeOnTheScreen();
  });
});

describe('the name of a meal that is logged again', () => {
  const PORRIDGE = meal('porridge', { day: YESTERDAY, title: 'Porridge', items: [food('oats', 'Oats', 380)] });

  /** The two places that offer earlier meals, and the way there from the start. */
  const PLACES: [string, () => Promise<unknown>][] = [
    ['the diary', () => screen.findByText('Nothing logged yet')],
    [
      'the ways to log food',
      async () => {
        await press('Log food');
        await screen.findByRole('button', { name: /^Search foods/ });
      },
    ],
  ];

  /** Takes the only food out that the meal has left. */
  async function takeOut(name: RegExp) {
    await press(name);
    await press('Remove');
    expect(await screen.findByText('No food here yet')).toBeOnTheScreen();
  }

  it.each(PLACES)('goes with the last of its foods, so that no other food is saved under it: from %s', async (_place, goThere) => {
    const { meals } = await openApp(ADULT, '/', [PORRIDGE]);
    await goThere();
    await press('Porridge');
    expect(await screen.findByLabelText('Meal name')).toHaveDisplayValue('Porridge');
    await takeOut(/^Oats, about 100 g/);
    await press('Add food');
    await press(/^Search foods/);
    await type('Search foods', 'banana');
    await press(/^Banana, raw/);
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await meals.forDays(TODAY, TODAY)).toMatchObject([{ title: 'Banana, raw', items: [{ name: 'Banana, raw' }] }]);
    expect(await screen.findByRole('button', { name: /^Banana, raw, .* · 1 item$/ })).toBeOnTheScreen();
  });

  it.each(PLACES)('stays through a correction in words, and one that is typed stays without any food too: from %s', async (_place, goThere) => {
    const { api } = await openApp(CONSENTED, '/', [PORRIDGE]);
    api.revise.mockResolvedValue(analysis([food('semolina', 'Semolina')], { title: 'Semolina pudding' }));
    await goThere();
    await press('Porridge');
    await type('Something not right?', 'It was semolina');
    await press('Fix it');
    expect(await screen.findByRole('button', { name: /^Semolina, about 100 g/ })).toBeOnTheScreen();
    expect(screen.getByLabelText('Meal name')).toHaveDisplayValue('Porridge');

    await type('Meal name', 'Breakfast in bed');
    await takeOut(/^Semolina, about 100 g/);
    expect(screen.getByLabelText('Meal name')).toHaveDisplayValue('Breakfast in bed');
  });

  it('gives way to the name of another one that is logged again in its place', async () => {
    await openApp(ADULT, '/', [PORRIDGE, meal('soup', { day: YESTERDAY, title: 'Soup of the day' })]);
    await press('Porridge');
    await takeOut(/^Oats, about 100 g/);
    await press('Add food');
    await press('Soup of the day');
    expect(await screen.findByRole('button', { name: /^soup-item, about 100 g/ })).toBeOnTheScreen();
    expect(screen.getByLabelText('Meal name')).toHaveDisplayValue('Soup of the day');
  });
});

describe('two quick taps on “Log again”', () => {
  it('start one meal, and do not ask about it as an unfinished one', async () => {
    await openApp(ADULT, '/', [meal('porridge', { day: YESTERDAY, title: 'Porridge' })]);
    await press('Porridge');
    expect(await screen.findByRole('button', { name: 'Add to diary' })).toBeOnTheScreen();

    // On a slow phone the second tap reaches the diary while the check screen slides in over it.
    await fireEvent.press(screen.getByRole('button', { name: 'Porridge', includeHiddenElements: true }));
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(screen.getByRole('button', { name: 'Add to diary' })).toBeOnTheScreen();

    await goBack();
    expect(await screen.findByRole('button', { name: UNFINISHED })).toBeOnTheScreen();
  });
});
