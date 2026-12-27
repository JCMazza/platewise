import { addDays, toDay, type FoodItem, type MealDraft } from '@platewise/core';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet, type ViewStyle } from 'react-native';
import type { Settings } from '@/data/settings-repository';
import { hasUnsavedWork } from '@/features/draft/draft-store';
import { MealApiError } from '@/services/meal-api';
import { palettes } from '@/ui/theme';
import { analysis, deferred, food, meal } from './support/fakes';
import { ADULT, aMomentPasses, choose, CONSENTED, goBack, hold, openApp, press, theNextDayBegins, type, waitUntilGone } from './support/open-app';

// The check screen: every meal passes through it before it is saved, and a saved meal opens on it
// again. Most of these tests start from a meal in the diary, so every number in them comes from this file.

const TODAY = toDay(new Date());
const YESTERDAY = addDays(TODAY, -1);

/** 130 kcal in 100 g, give or take, with one portion of its own. */
const RICE: FoodItem = { ...food('rice', 'Rice', 130), portions: [{ label: '1 cup', grams: 160 }] };
const CHICKEN = food('chicken', 'Chicken', 165);
const LUNCH = meal('lunch', { day: TODAY, slot: 'lunch', title: 'Chicken and rice', origin: 'text', items: [RICE, CHICKEN] });
const IN_DIARY = 'Chicken and rice, about 295 kcal · 2 items';

const PORRIDGE = meal('porridge', { day: YESTERDAY, title: 'Porridge', origin: 'text', items: [food('oats', 'Oats', 380)] });
const PORRIDGE_IN_DIARY = 'Porridge, about 380 kcal · 1 item';

/** Entered by hand with its calories and without a weight, so its amount is counted in portions. */
const PIE: FoodItem = { ...food('pie', 'Pie', 412), grams: { low: 100, likely: 100, high: 100 }, source: { kind: 'custom' }, weightUnknown: true };

const OFFLINE = 'Could not reach the server. Check your connection and try again.';
/** The diary's offer to go on with a meal that was started and not saved, or with a saved one that was changed. */
const UNFINISHED = /^(Unfinished meal|Unsaved changes)/;

/** What a screen reader is told in so many words, next to what it reads from the screen. */
const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');

/** Opens the meal of today's diary on the check screen. */
async function openMeal(settings: Partial<Settings> = ADULT) {
  const fixture = await openApp(settings, '/', [LUNCH]);
  await press(IN_DIARY);
  await screen.findByRole('button', { name: 'Save changes' });
  return fixture;
}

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

/** Goes to yesterday's diary, moves its meal to today on the check screen and saves it. */
async function movePorridgeToToday() {
  const fixture = await openApp(ADULT, '/', [PORRIDGE]);
  await press('Previous day');
  await press(PORRIDGE_IN_DIARY);
  await screen.findByRole('button', { name: 'Save changes' });
  await press('A day later');
  await press('Save changes');
  await waitUntilGone('Save changes');
  return fixture;
}

describe('the amount of a food', () => {
  it('goes up and down in steps of ten grams', async () => {
    await openMeal();
    await press(/^Rice, about 100 g · 130 kcal/);
    expect(screen.getByLabelText('Amount (g)')).toHaveDisplayValue('100');

    await press('10 grams more');
    expect(screen.getByRole('button', { name: 'Rice, 110 g · 143 kcal' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Amount (g)')).toHaveDisplayValue('110');

    await press('10 grams less');
    await press('10 grams less');
    expect(screen.getByRole('button', { name: 'Rice, 90 g · 117 kcal' })).toBeOnTheScreen();
    // The total of the meal follows: 117 kcal of rice and 165 kcal of chicken.
    expect(screen.getByLabelText(/^282 kcal, estimated range /)).toBeOnTheScreen();
  });

  it('can be typed, with a comma or a point', async () => {
    await openMeal();
    await press(/^Rice, about 100 g/);

    await type('Amount (g)', '250');
    expect(screen.getByRole('button', { name: 'Rice, 250 g · 325 kcal' })).toBeOnTheScreen();

    await type('Amount (g)', '62,5');
    expect(screen.getByRole('button', { name: 'Rice, 63 g · 81 kcal' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Amount (g)')).toHaveDisplayValue('62,5');
  });

  it('is asked for again when it can be read in two ways, until one of them is typed', async () => {
    await openMeal();
    await press(/^Rice, about 100 g/);
    for (const text of ['7', '70', '70.', '70.1', '70.12', '70.125']) await type('Amount (g)', text);
    expect(screen.getByText('Enter 70125 or 70.13')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Rice, 100 g · 130 kcal' })).toBeOnTheScreen();

    await fireEvent(screen.getByLabelText('Amount (g)'), 'blur');
    expect(screen.getByLabelText('Amount (g)')).toHaveDisplayValue('70.125');
    expect(screen.getByText('Enter 70125 or 70.13')).toBeOnTheScreen();

    await type('Amount (g)', '70.13');
    expect(screen.queryByText(/^Enter /)).toBeNull();
    expect(screen.getByRole('button', { name: 'Rice, 70 g · 91 kcal' })).toBeOnTheScreen();
  });

  // The keys on the way to “1,234” give 1.23, a thousandth of what the app itself writes that way.
  it('holds the meal back as long as it is asked for, and leaves nothing of an answer that never came', async () => {
    const { meals } = await openMeal();
    const save = () => screen.getByRole('button', { name: 'Save changes' });
    const typeKeys = async () => {
      for (const text of ['1', '1,', '1,2', '1,23', '1,234']) await type('Amount (g)', text);
    };
    await press(/^Rice, about 100 g/);
    await typeKeys();
    await fireEvent(screen.getByLabelText('Amount (g)'), 'blur');
    expect(save()).toBeDisabled();

    await type('Amount (g)', '1234');
    expect(save()).toBeEnabled();
    await type('Amount (g)', '90');
    await fireEvent(screen.getByLabelText('Amount (g)'), 'blur');

    // The field is gone with the editor, and its question too.
    await typeKeys();
    await press('Rice, 90 g · 117 kcal');
    expect(screen.queryByLabelText('Amount (g)')).toBeNull();
    expect(save()).toBeEnabled();
    await press('Save changes');
    await waitUntilGone('Save changes');
    expect(await meals.all()).toMatchObject([{ items: [{ name: 'Rice', grams: { likely: 90 } }, { name: 'Chicken' }] }]);
  });

  // Jest lays nothing out. The phone lines the row up along its upper edge, so what comes up below the field moves nothing beside it.
  it('has its buttons level with its field, also while the field says something below itself', async () => {
    await openMeal();
    await press(/^Rice, about 100 g/);
    let row = screen.getByLabelText('Amount (g)').parent!;
    while (!within(row).queryByRole('button', { name: '10 grams more' })) row = row.parent!;
    expect(row).toHaveStyle({ flexDirection: 'row', alignItems: 'flex-start' });
    // The name of the field is above all of the row. Inside it would push the field down and not the buttons.
    expect(within(row).queryByText('Amount (g)')).toBeNull();
    expect(screen.getByText('Amount (g)')).toBeOnTheScreen();
  });

  it('leaves its field where it is while it is typed, though the ranges above it are over with the first digit', async () => {
    await openMeal();
    const rice = await screen.findByRole('button', { name: /^Rice, about 100 g · 130 kcal \(/ });
    /** The words of the card, which stand above the field. */
    const words = rice.parent!;
    await fireEvent(words, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 330, height: 96 } } });
    expect(words).not.toHaveStyle({ minHeight: 96 });

    await fireEvent.press(rice);
    await type('Amount (g)', '1');
    // They are a line shorter now on a narrow phone, but keep their room.
    expect(screen.getByRole('button', { name: 'Rice, 1 g · 1 kcal' })).toBeOnTheScreen();
    await fireEvent(words, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 330, height: 96 } } });
    expect(words).toHaveStyle({ minHeight: 96 });

    // The other food still has a range, and so has the meal. With the last one that goes, its line says something else.
    expect(screen.getByText(/^Estimated range /)).toBeOnTheScreen();
    await press('Rice, 1 g · 1 kcal');
    expect(words).not.toHaveStyle({ minHeight: 96 });
    await press(/^Chicken, about 100 g/);
    await type('Amount (g)', '150');
    expect(screen.queryByText(/^Estimated range /)).toBeNull();
    expect(screen.getByText('Based on the amounts below')).toBeOnTheScreen();
    expect(screen.getByLabelText('249 kcal')).toBeOnTheScreen();
  });

  it('follows a portion of the food, or a share of what is there', async () => {
    await openMeal();
    await press(/^Rice, about 100 g/);

    await press('1 cup (160 g)');
    expect(screen.getByRole('button', { name: 'Rice, 160 g · 208 kcal' })).toBeOnTheScreen();

    await press('Half of this');
    expect(screen.getByRole('button', { name: 'Rice, 80 g · 104 kcal' })).toBeOnTheScreen();

    await press('One and a half times this');
    expect(screen.getByRole('button', { name: 'Rice, 120 g · 156 kcal' })).toBeOnTheScreen();

    await press('Twice this');
    expect(screen.getByRole('button', { name: 'Rice, 240 g · 312 kcal' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Amount (g)')).toHaveDisplayValue('240');
  });

  it('shows which portion it is, once somebody has said so', async () => {
    // An estimate that comes to the weight of a scoop by chance.
    const rice: FoodItem = { ...RICE, portions: [{ label: '1 scoop', grams: 100 }, { label: '1 cup', grams: 160 }, { label: '1 bowl', grams: 160 }] };
    await openApp(ADULT, '/', [{ ...LUNCH, items: [rice, CHICKEN] }]);
    await press(IN_DIARY);
    await press(/^Rice, about 100 g/);
    const chosen = () => screen.queryAllByRole('button', { selected: true }).map((chip) => chip.props.accessibilityLabel as string);
    expect(chosen()).toEqual([]);

    await press('1 cup (160 g)');
    expect(chosen()).toEqual(['1 cup (160\u00a0g)']);
    await press('1 scoop (100 g)');
    expect(chosen()).toEqual(['1 scoop (100\u00a0g)']);
    await press('10 grams more');
    expect(chosen()).toEqual([]);
    await type('Amount (g)', '160');
    expect(chosen()).toEqual(['1 cup (160\u00a0g)']);
  });

  it('offers a share as a number in the language of the phone, and says it in words', async () => {
    const shares = () => ['Half of this', 'One and a half times this', 'Twice this'].map((name) => screen.getByRole('button', { name }));
    await openMeal();
    await press(/^Rice, about 100 g/);
    [0.5, 1.5, 2].forEach((factor, index) => expect(shares()[index]).toHaveTextContent(`${factor.toLocaleString()}×`));

    const german = new Intl.NumberFormat('de-DE');
    const written = jest.spyOn(Number.prototype, 'toLocaleString').mockImplementation(function (this: number) {
      return german.format(this);
    });
    await press('10 grams more');
    written.mockRestore();
    ['0,5×', '1,5×', '2×'].forEach((label, index) => expect(shares()[index]).toHaveTextContent(label));
  });

  it('is said when a button changes it, because it changes somewhere else on the card', async () => {
    await openMeal();
    await press(/^Rice, about 100 g/);
    announce.mockClear();

    // A share of an estimate is still an estimate.
    await press('Twice this');
    expect(announce.mock.calls).toEqual([['about 200\u00a0g']]);

    await press('10 grams more');
    expect(announce).toHaveBeenLastCalledWith('210\u00a0g');
    await press('1 cup (160 g)');
    expect(announce).toHaveBeenLastCalledWith('160\u00a0g');
    await press('Half of this');
    expect(announce).toHaveBeenLastCalledWith('80\u00a0g');
    expect(announce).toHaveBeenCalledTimes(4);

    // Typing is not a button: the field is where the screen reader already is.
    await type('Amount (g)', '250');
    expect(announce).toHaveBeenCalledTimes(4);
  });

  it('stops at nothing left, on the screen and in what is said', async () => {
    await openMeal();
    await press(/^Rice, about 100 g/);
    await type('Amount (g)', '5');
    announce.mockClear();

    await press('10 grams less');
    await press('10 grams less');
    expect(announce.mock.calls).toEqual([['0\u00a0g'], ['0\u00a0g']]);
    expect(screen.getByLabelText('Amount (g)')).toHaveDisplayValue('0');
    expect(screen.getByRole('button', { name: 'Rice, 0 g · 0 kcal' })).toBeOnTheScreen();
  });

  it('is said in portions for a food whose weight nobody knows', async () => {
    await openApp(ADULT, '/', [meal('dessert', { day: TODAY, title: 'Dessert', origin: 'manual', items: [PIE] })]);
    await press(/^Dessert/);
    await press('Pie, 1 portion · 412 kcal');
    announce.mockClear();

    await press('Twice this');
    expect(announce.mock.calls).toEqual([['2\u00a0portions']]);
    expect(screen.getByRole('button', { name: 'Pie, 2 portions · 824 kcal' })).toBeOnTheScreen();
  });
});

describe('the weight of a food that was entered without one', () => {
  const WEIGHT = 'Weight (g), if you know it';

  /** Opens a pie with its calories and no weight, down to the field for the weight. */
  async function openPie() {
    const fixture = await openApp(ADULT, '/', [meal('dessert', { day: TODAY, title: 'Dessert', origin: 'manual', items: [PIE] })]);
    await press(/^Dessert/);
    await press('Pie, 1 portion · 412 kcal');
    return fixture;
  }

  // A button does not take the cursor out of a field, so nothing tells the field that the typing is over.
  it('counts while it is typed, and is saved with the cursor still in its field', async () => {
    const { meals } = await openPie();
    for (const text of ['1', '18', '180']) await type(WEIGHT, text);
    // The calories were given for what was eaten, whatever it weighs.
    expect(screen.getByRole('button', { name: 'Pie, 180 g · 412 kcal' })).toBeOnTheScreen();
    expect(screen.getByLabelText(WEIGHT)).toHaveDisplayValue('180');

    await press('Save changes');
    await waitUntilGone('Save changes');
    const [saved] = await meals.all();
    expect(saved?.items).toEqual([{ ...PIE, grams: { low: 180, likely: 180, high: 180 }, per100g: expect.anything(), weightUnknown: undefined }]);
    expect(saved?.items[0]?.per100g.kcal).toBeCloseTo(412 / 1.8, 6);
  });

  it('is an amount like any other once the typing is over', async () => {
    await openPie();
    await type(WEIGHT, '180');
    await fireEvent(screen.getByLabelText(WEIGHT), 'endEditing');
    expect(screen.queryByLabelText(WEIGHT)).toBeNull();
    expect(screen.getByLabelText('Amount (g)')).toHaveDisplayValue('180');

    // From here on, more grams are more calories.
    await type('Amount (g)', '90');
    expect(screen.getByRole('button', { name: 'Pie, 90 g · 206 kcal' })).toBeOnTheScreen();
  });

  it('is unknown again when the field is emptied', async () => {
    await openPie();
    await type(WEIGHT, '18');
    await type(WEIGHT, '');
    expect(screen.getByRole('button', { name: 'Pie, 1 portion · 412 kcal' })).toBeOnTheScreen();
    await fireEvent(screen.getByLabelText(WEIGHT), 'endEditing');
    expect(screen.getByLabelText(WEIGHT)).toHaveDisplayValue('');
  });

  it('stays unknown and is asked for again when it can be read in two ways', async () => {
    await openPie();
    for (const text of ['7', '70', '70.', '70.1', '70.12', '70.125']) await type(WEIGHT, text);
    expect(screen.getByRole('button', { name: 'Pie, 1 portion · 412 kcal' })).toBeOnTheScreen();
    expect(screen.getByText('Enter 70125 or 70.13')).toBeOnTheScreen();
    expect(screen.queryByText('The values you entered stay the same.')).toBeNull();

    // The field is still there after the typing, and so is what it asks.
    await fireEvent(screen.getByLabelText(WEIGHT), 'endEditing');
    expect(screen.getByLabelText(WEIGHT)).toHaveDisplayValue('70.125');
    expect(screen.getByText('Enter 70125 or 70.13')).toBeOnTheScreen();

    await type(WEIGHT, '70.13');
    expect(screen.queryByText(/^Enter /)).toBeNull();
    expect(screen.getByRole('button', { name: 'Pie, 70 g · 412 kcal' })).toBeOnTheScreen();
  });

  it('is asked for in place of a text that is no number, but not on the way to one', async () => {
    await openPie();
    await type(WEIGHT, 'a lot');
    expect(screen.getByText('Please enter a number')).toBeOnTheScreen();
    await type(WEIGHT, '.');
    expect(screen.queryByText('Please enter a number')).toBeNull();
    expect(screen.getByText('The values you entered stay the same.')).toBeOnTheScreen();
    await fireEvent(screen.getByLabelText(WEIGHT), 'endEditing');
    expect(screen.getByText('Please enter a number')).toBeOnTheScreen();
  });

  it('gives way to the amount when a button changes that', async () => {
    await openPie();
    await type(WEIGHT, '180');
    await press('Half of this');
    expect(screen.getByRole('button', { name: 'Pie, 90 g · 206 kcal' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Amount (g)')).toHaveDisplayValue('90');
    expect(screen.queryByLabelText(WEIGHT)).toBeNull();
  });
});

describe('the foods of a meal', () => {
  it('removes a food, down to an empty meal that cannot be saved', async () => {
    const { meals } = await openMeal();
    await press(/^Chicken, about 100 g/);
    await press('Remove');
    expect(screen.queryByRole('button', { name: /^Chicken/ })).toBeNull();
    expect(screen.getByText('1 item')).toBeOnTheScreen();

    await press(/^Rice, about 100 g/);
    await press('Remove');
    expect(await screen.findByText('No food left')).toBeOnTheScreen();
    expect(screen.getByText('Add what you had, or delete the meal below. Until then your diary keeps it as it was.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add food' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    // Nothing reaches the diary before it is saved.
    expect(await meals.all()).toMatchObject([{ id: 'lunch', items: [{ name: 'Rice' }, { name: 'Chicken' }] }]);
  });

  it('adds another food', async () => {
    const { meals } = await openMeal();
    await press('Add another food');
    await press(/^Search foods/);
    await type('Search foods', 'banana');
    await press(/^Banana, raw/);

    expect(await screen.findByText('3 items')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();

    await press('Save changes');
    await waitUntilGone('Save changes');
    expect(await screen.findByRole('button', { name: /^Chicken and rice, about \d+ kcal · 3 items$/ })).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([{ id: 'lunch', origin: 'text', items: [{ name: 'Rice' }, { name: 'Chicken' }, { name: 'Banana, raw' }] }]);
  });

  it('adds cooking oil as a food of its own', async () => {
    const { draft } = await openMeal();
    await press('A little (5 g)');
    expect(await screen.findByRole('button', { name: /^Cooking oil, 5 g · \d+ kcal$/ })).toBeOnTheScreen();
    expect(screen.getByText('3 items')).toBeOnTheScreen();
    expect(draft.getState().draft.items.at(-1)).toMatchObject({ name: 'Cooking oil', grams: { low: 5, likely: 5, high: 5 }, source: { kind: 'usda' } });
  });

  it('shows which amount of oil was added, and changes it or takes it out where it was asked about', async () => {
    const { draft } = await openMeal();
    const oil = () => draft.getState().draft.items.filter(({ name }) => name === 'Cooking oil').map(({ grams }) => grams.likely);
    const amount = (name: string) => screen.getByRole('button', { name });
    expect(amount('A little (5 g)')).not.toBeSelected();

    await press('A little (5 g)');
    expect(amount('A little (5 g)')).toBeSelected();
    expect(screen.getByText('Added to the foods above. Tap the amount again to take it out.')).toBeOnTheScreen();
    expect(screen.queryByText('Add it if it is not listed above.')).toBeNull();

    // Another amount, not more of it.
    await press('A lot (20 g)');
    expect(oil()).toEqual([20]);
    expect(amount('A little (5 g)')).not.toBeSelected();
    expect(amount('A lot (20 g)')).toBeSelected();

    // It is a food like any other, so its amount can be one that is not offered here.
    await press(/^Cooking oil, 20 g/);
    await press('10 grams more');
    expect(screen.getByText('Added to the foods above.')).toBeOnTheScreen();
    expect(amount('A lot (20 g)')).not.toBeSelected();

    await press('Some (10 g)');
    await press('Some (10 g)');
    expect(oil()).toEqual([]);
    expect(screen.getByText('Add it if it is not listed above.')).toBeOnTheScreen();
    expect(screen.getByText('2 items')).toBeOnTheScreen();
  });

  it('says nothing of a range for a meal that never had one', async () => {
    await startMeal();
    expect(screen.getByLabelText('122 kcal')).toBeOnTheScreen();
    expect(screen.queryByText(/^Estimated range |^Based on /)).toBeNull();
  });

  it('does not ask about oil for a food that was picked by itself', async () => {
    await startMeal();
    expect(screen.getByLabelText('Something not right?')).toBeOnTheScreen();
    expect(screen.queryByText('Cooked with oil?')).toBeNull();
  });

  it('asks about the oil it can add, and says nothing of a picture the meal does not have', async () => {
    await openMeal();
    expect(screen.queryByLabelText('Your picture')).toBeNull();
    expect(screen.getByText('Cooked with oil?')).toBeOnTheScreen();
    expect(screen.getByText('Add it if it is not listed above.')).toBeOnTheScreen();
    expect(screen.queryByText(/picture/i)).toBeNull();
    expect(screen.queryByText(/butter/i)).toBeNull();
  });

  it('says of a meal with a picture that oil hardly shows in one', async () => {
    await openApp(ADULT, '/', [{ ...LUNCH, photo: 'lunch.jpg' }]);
    await press(IN_DIARY);
    expect(await screen.findByLabelText('Your picture')).toBeOnTheScreen();
    expect(screen.getByText('Cooked with oil?')).toBeOnTheScreen();
    expect(screen.getByText('It hardly shows in a picture. Add it if it is not listed above.')).toBeOnTheScreen();
  });

  it('says so of a picture that was only just taken, too', async () => {
    const { api, draft } = await openApp(CONSENTED, '/review');
    api.scan.mockResolvedValue(analysis([RICE]));
    await act(async () => draft.getState().scan({ kind: 'photo', uri: 'file:///camera.jpg' }));
    // The picture is stored with the meal when the meal is saved. Until then the screen shows it from where it was taken.
    expect(await screen.findByLabelText('Your picture')).toBeOnTheScreen();
    expect(screen.getByText('It hardly shows in a picture. Add it if it is not listed above.')).toBeOnTheScreen();
  });

  it('renames a food and takes values typed by hand', async () => {
    await openMeal();
    await press(/^Rice, about 100 g/);
    await type('Name', 'Fried rice');
    expect(screen.getByRole('button', { name: /^Fried rice, about 100 g · 130 kcal/ })).toBeOnTheScreen();
    expect(screen.queryByText('Entered by you')).toBeNull();

    await press('Change calories and macros');
    await type('Calories (kcal)', '163');
    expect(screen.getByRole('button', { name: /^Fried rice, about 100 g · 163 kcal/ })).toBeOnTheScreen();
    // The value no longer comes from where it came from before, and the screen says so.
    expect(screen.getByText('Entered by you')).toBeOnTheScreen();
  });

  it('asks again for a value that can be read in two ways', async () => {
    await openMeal();
    await press(/^Rice, about 100 g/);
    await press('Change calories and macros');
    await type('Calories (kcal)', '1,234');
    expect(screen.getByText('Enter 1234 or 1,23')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Rice, about 100 g · 130 kcal/ })).toBeOnTheScreen();

    await type('Calories (kcal)', '1234');
    expect(screen.queryByText(/^Enter /)).toBeNull();
    expect(screen.getByRole('button', { name: /^Rice, about 100 g · 1.234 kcal/ })).toBeOnTheScreen();
  });
});

describe('the numbers of a meal', () => {
  it('say what it is made of, not how far it is to the target, which is one for the whole day', async () => {
    await openMeal({ ...ADULT, target: { kcal: 2000, protein: 100, carbs: 250, fat: 67, fiber: 28, origin: 'manual' } });
    const protein = await screen.findByLabelText('Protein 10 g');
    expect(screen.getByLabelText('Carbs 20 g')).toBeOnTheScreen();
    expect(screen.getByLabelText('Fat 8 g')).toBeOnTheScreen();
    expect(screen.getByLabelText(/^295 kcal, estimated range /)).toBeOnTheScreen();

    const bars = protein.parent!.parent!.queryAll(({ props }) => props.accessibilityElementsHidden === true);
    expect(bars).toHaveLength(1);
    expect(bars[0]!.queryAll(() => true).map(({ props }) => StyleSheet.flatten<ViewStyle>(props.style)?.flex)).toEqual([10, 20, 8]);
  });
});

describe('a correction in words', () => {
  it('rewrites the foods, and can be undone', async () => {
    const { api } = await openMeal(CONSENTED);
    const answer = deferred<MealDraft>();
    api.revise.mockReturnValue(answer.promise);
    await type('Something not right?', ' It was turkey, not chicken ');
    await press('Fix it');

    expect(await screen.findByText('Applying your correction…')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(api.revise).toHaveBeenCalledTimes(1);
    expect(api.revise.mock.calls[0]?.[0]).toMatchObject([{ name: 'Rice' }, { name: 'Chicken' }]);
    expect(api.revise.mock.calls[0]?.[1]).toBe('It was turkey, not chicken');

    await act(async () => answer.resolve(analysis([RICE, food('turkey', 'Turkey', 135)])));
    expect(await screen.findByText('Correction applied')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Turkey, about 100 g · 135 kcal/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Chicken/ })).toBeNull();
    expect(screen.getByLabelText('Something not right?')).toHaveDisplayValue('');

    await press('Undo');
    expect(screen.getByRole('button', { name: /^Chicken, about 100 g · 165 kcal/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Turkey/ })).toBeNull();
    expect(screen.queryByText('Correction applied')).toBeNull();
  });

  it('is sent by the key of the keyboard as well', async () => {
    const { api } = await openMeal(CONSENTED);
    api.revise.mockResolvedValue(analysis([RICE]));
    const field = screen.getByLabelText('Something not right?');
    // There is nothing to send yet.
    await fireEvent(field, 'submitEditing');
    expect(api.revise).not.toHaveBeenCalled();

    await type('Something not right?', 'There was no chicken');
    expect(field).toHaveProp('returnKeyType', 'send');
    await fireEvent(field, 'submitEditing');
    expect(await screen.findByText('Correction applied')).toBeOnTheScreen();
    expect(api.revise.mock.calls).toEqual([[expect.anything(), 'There was no chicken']]);
  });

  it('asks for consent first, and goes on by itself after a yes', async () => {
    const { api, settings } = await openMeal(ADULT);
    api.revise.mockResolvedValue(analysis([RICE]));
    await type('Something not right?', 'There was no chicken');
    await press('Fix it');
    expect(await screen.findByText('Let AI look at your food?')).toBeOnTheScreen();
    expect(api.revise).not.toHaveBeenCalled();

    await press('Allow AI analysis');
    expect(await screen.findByText('Correction applied')).toBeOnTheScreen();
    expect((await settings.load()).aiConsent).toMatchObject({ version: 1 });
    expect(screen.queryByRole('button', { name: /^Chicken/ })).toBeNull();

    // This once, and not again whenever the screen is shown.
    await type('Something not right?', 'The rice was fried');
    await press('Add another food');
    await goBack();
    await aMomentPasses();
    expect(api.revise.mock.calls).toEqual([[expect.anything(), 'There was no chicken']]);
  });

  it('is not sent after a no, and its words are still there', async () => {
    const { api } = await openMeal(ADULT);
    await type('Something not right?', 'There was no chicken');
    await press('Fix it');
    await press('Not now');
    await waitFor(() => expect(screen).toHavePathname('/review'));
    await aMomentPasses();
    expect(screen.getByLabelText('Something not right?')).toHaveDisplayValue('There was no chicken');
    expect(api.revise).not.toHaveBeenCalled();
  });

  it('is still there for somebody who comes back to the meal', async () => {
    await openMeal(CONSENTED);
    await type('Something not right?', 'There was no chicken');
    await goBack();
    // Nothing else was changed, but these words would be lost.
    await press(UNFINISHED);
    expect(await screen.findByLabelText('Something not right?')).toHaveDisplayValue('There was no chicken');
  });

  it('keeps the foods and the words when it fails, and can be tried again', async () => {
    const { api } = await openMeal(CONSENTED);
    api.revise.mockRejectedValueOnce(new MealApiError('offline', OFFLINE)).mockResolvedValueOnce(analysis([RICE]));
    await type('Something not right?', 'There was no chicken');
    await press('Fix it');

    expect(await screen.findByText(OFFLINE)).toBeOnTheScreen();
    expect(screen.getByLabelText('Something not right?')).toHaveDisplayValue('There was no chicken');
    expect(screen.getByRole('button', { name: /^Chicken, about 100 g/ })).toBeOnTheScreen();

    await press('Try again');
    expect(await screen.findByText('Correction applied')).toBeOnTheScreen();
    expect(screen.queryByText(OFFLINE)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Chicken/ })).toBeNull();
    expect(api.revise).toHaveBeenCalledTimes(2);
    // The words have done their work. Left in the field, “Fix it” would send them a second time.
    expect(screen.getByLabelText('Something not right?')).toHaveDisplayValue('');
    expect(screen.getByRole('button', { name: 'Fix it' })).toBeDisabled();
  });

  it('keeps other words that were typed after a failure, because “Try again” sends the first ones', async () => {
    const { api } = await openMeal(CONSENTED);
    api.revise.mockRejectedValueOnce(new MealApiError('offline', OFFLINE)).mockResolvedValueOnce(analysis([RICE]));
    await type('Something not right?', 'There was no chicken');
    await press('Fix it');
    expect(await screen.findByText(OFFLINE)).toBeOnTheScreen();

    await type('Something not right?', 'The rice was fried');
    await press('Try again');
    expect(await screen.findByText('Correction applied')).toBeOnTheScreen();
    expect(api.revise).toHaveBeenLastCalledWith(expect.anything(), 'There was no chicken');
    expect(screen.getByLabelText('Something not right?')).toHaveDisplayValue('The rice was fried');
  });
});

describe('saving a meal with a correction that was typed but not sent', () => {
  const QUESTION = 'Apply your correction first?';

  async function typeAndSave() {
    const fixture = await openMeal(CONSENTED);
    fixture.api.revise.mockResolvedValue(analysis([RICE]));
    await type('Something not right?', 'There was no chicken');
    await press('Save changes');
    expect(await screen.findByText(QUESTION)).toBeOnTheScreen();
    expect(screen.getByText('What you typed under “Something not right?” is not in the meal yet.')).toBeOnTheScreen();
    return fixture;
  }

  it('sends it first when asked to, and leaves the saving to the next press', async () => {
    const { api, meals } = await typeAndSave();
    await press('Fix it first');
    expect(await screen.findByText('Correction applied')).toBeOnTheScreen();
    expect(api.revise.mock.calls).toEqual([[expect.anything(), 'There was no chicken']]);
    expect(await meals.all()).toMatchObject([{ items: [{ name: 'Rice' }, { name: 'Chicken' }] }]);

    await press('Save changes');
    await waitUntilGone('Save changes');
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(await meals.all()).toMatchObject([{ items: [{ name: 'Rice' }] }]);
  });

  it('can do without it', async () => {
    const { api, draft, meals } = await typeAndSave();
    await press('Save without it');
    await waitUntilGone('Save changes');
    expect(await screen.findByRole('button', { name: IN_DIARY })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
    expect(api.revise).not.toHaveBeenCalled();
    expect(draft.getState().correction).toBe('');
    expect(await meals.all()).toMatchObject([{ items: [{ name: 'Rice' }, { name: 'Chicken' }] }]);
  });

  it('changes nothing when the question is left', async () => {
    const { api, meals } = await typeAndSave();
    const save = jest.spyOn(meals, 'save');
    await press('Cancel');
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(screen.getByLabelText('Something not right?')).toHaveDisplayValue('There was no chicken');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
    expect(api.revise).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });
});

describe('an analysis that is added to a meal of the diary', () => {
  it('is told of and can be taken back, which leaves nothing to save', async () => {
    const { api } = await openMeal(CONSENTED);
    api.describe.mockResolvedValue(analysis([food('tea', 'Tea', 1), food('cake', 'Cake', 350)]));
    await press('Add another food');
    await press(/^Describe it/);
    await type('What did you have?', 'tea and cake');
    await press('Continue');
    expect(await screen.findByText('2 foods added to your meal')).toBeOnTheScreen();
    expect(screen.getByText('4 items')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Discard changes' })).toBeOnTheScreen();

    await press('Undo');
    expect(screen.queryByText('2 foods added to your meal')).toBeNull();
    expect(screen.getByText('2 items')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Discard changes' })).toBeNull();
    await goBack();
    await goBack();
    expect(await screen.findByRole('button', { name: IN_DIARY })).toBeOnTheScreen();
    await aMomentPasses();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
  });
});

describe('the picture of a meal', () => {
  /** The box at the top of the screen, whether its picture is in it yet or not. */
  const boxes = () => screen.container.queryAll(({ type: element }) => element === 'ViewManagerAdapter_ExpoImage');

  it('has its place on the screen before it is ready, so that nothing moves when it comes', async () => {
    const { api, draft, media } = await openApp(CONSENTED, '/review');
    const ready = deferred<Awaited<ReturnType<typeof media.prepare>>>();
    media.prepare.mockReturnValue(ready.promise);
    api.scan.mockReturnValue(deferred<MealDraft>().promise);
    expect(boxes()).toHaveLength(0);
    await act(async () => void draft.getState().scan({ kind: 'photo', uri: 'file:///camera.jpg' }));
    const [empty] = boxes();
    // An empty box says nothing to a screen reader.
    expect(screen.queryByLabelText('Your picture')).toBeNull();

    await act(async () => ready.resolve({ images: [], previewUri: 'file:///cache/preview.jpg' }));
    expect(await screen.findByLabelText('Your picture')).toBeOnTheScreen();
    expect(boxes()).toHaveLength(1);
    expect(boxes()[0]?.props.style).toEqual(empty?.props.style);
  });

  it('gives its place back when it cannot be read', async () => {
    const { draft, media } = await openApp(CONSENTED, '/review');
    const ready = deferred<never>();
    media.prepare.mockReturnValue(ready.promise);
    await act(async () => void draft.getState().scan({ kind: 'photo', uri: 'file:///camera.jpg' }));
    expect(boxes()).toHaveLength(1);
    await act(async () => ready.reject(new Error('This format is not supported')));
    expect(await screen.findByText('This picture or video could not be read. Try another one.')).toBeOnTheScreen();
    expect(boxes()).toHaveLength(0);
  });
});

describe('where the meal goes', () => {
  it('changes the name, the meal and the day, and the diary opens on that day', async () => {
    const { meals } = await openMeal();
    await type('Meal name', 'Late lunch');
    await choose('Dinner');
    await press('A day earlier');
    expect(screen.getByText('Yesterday')).toBeOnTheScreen();

    await press('Save changes');
    await waitUntilGone('Save changes');
    // The diary has gone where the meal went. On today, where it was, the save would look lost.
    expect(await screen.findByRole('button', { name: 'Late lunch, about 295 kcal · 2 items' })).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: /^Yesterday, .+, has entries$/ })).toBeSelected();
    expect(screen.getByText('Dinner')).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([{ id: 'lunch', day: YESTERDAY, slot: 'dinner', title: 'Late lunch' }]);
  });

  // On one line only the end of a long name would be in view, right after the field was opened to read it.
  it('has room for all of a long name, on as many lines as that takes, and keeps it one line of words', async () => {
    const { meals } = await openMeal();
    const name = screen.getByLabelText('Meal name');
    expect(name).toHaveProp('multiline', true);
    // The key for a new line ends the input instead.
    expect(name).toHaveProp('submitBehavior', 'blurAndSubmit');
    expect(name).toHaveProp('returnKeyType', 'done');

    // Pasted from a menu.
    await type('Meal name', 'Chicken curry\r\n  with rice\nand naan');
    expect(name).toHaveDisplayValue('Chicken curry with rice and naan');
    await press('Save changes');
    await waitUntilGone('Save changes');
    expect(await screen.findByRole('button', { name: /^Chicken curry with rice and naan, / })).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([{ id: 'lunch', title: 'Chicken curry with rice and naan' }]);
  });

  it('leaves nothing behind on the day it was moved from, also not until that is read again', async () => {
    const { meals } = await movePorridgeToToday();
    jest.spyOn(meals, 'forDays').mockReturnValue(new Promise(() => undefined));
    await press('Previous day');
    expect(await screen.findByText('Nothing logged this day')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: PORRIDGE_IN_DIARY })).toBeNull();
  });

  it('brings the diary back to today with a meal that is moved there', async () => {
    const { meals } = await movePorridgeToToday();
    expect(await screen.findByRole('button', { name: PORRIDGE_IN_DIARY })).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: /^Today, .+, has entries$/ })).toBeSelected();
    expect(await meals.all()).toMatchObject([{ id: 'porridge', day: TODAY }]);
  });

  it('leaves the diary following the calendar after a meal was saved for today', async () => {
    await movePorridgeToToday();
    expect(await screen.findByRole('button', { name: /^Today, .+, has entries$/ })).toBeSelected();

    // The diary was not left on that date. A day later it shows the new day, and the meal was yesterday.
    await theNextDayBegins();
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Today, .+, nothing logged$/ })).toBeSelected();
    expect(screen.getByRole('button', { name: /^Yesterday, .+, has entries$/ })).not.toBeSelected();
  });

  it('says the day when it changes', async () => {
    await openMeal();
    announce.mockClear();
    await press('A day earlier');
    // These tests run the app as an iPhone does, where nothing reads a text aloud because it changed.
    expect(announce.mock.calls).toEqual([['Yesterday']]);

    await press('A day later');
    expect(announce.mock.calls).toEqual([['Yesterday'], ['Today']]);
    // On Android the text is read by itself when it changes, so it has to stay a live region.
    expect(screen.getByText('Today')).toHaveProp('accessibilityLiveRegion', 'polite');
  });

  it('follows the calendar while the meal is open over midnight', async () => {
    const { meals } = await openMeal();
    expect(screen.getByText('Today')).toBeOnTheScreen();

    await theNextDayBegins();
    expect(await screen.findByText('Yesterday')).toBeOnTheScreen();
    await press('A day later');
    expect(screen.getByText('Today')).toBeOnTheScreen();
    await press('Save changes');
    await waitUntilGone('Save changes');
    expect(await meals.all()).toMatchObject([{ id: 'lunch', day: addDays(TODAY, 1) }]);
  });

  it('does not let a meal move into the future', async () => {
    await openMeal();
    expect(screen.getByText('Today')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'A day later' })).toBeDisabled();

    await press('A day earlier');
    expect(screen.getByText('Yesterday')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'A day later' })).toBeEnabled();

    await press('A day later');
    expect(screen.getByText('Today')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'A day later' })).toBeDisabled();
  });
});

describe('a meal that is not in the diary yet', () => {
  it('goes to the day picked for it, and the diary opens there', async () => {
    const { meals } = await startMeal();
    await press('A day earlier');
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: /^Banana, raw, .* · 1 item$/ })).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: /^Yesterday, .+, has entries$/ })).toBeSelected();
    expect(await meals.all()).toMatchObject([{ day: YESTERDAY, items: [{ name: 'Banana, raw' }] }]);
  });

  it('is kept when discarding is cancelled', async () => {
    const { draft } = await startMeal();
    // There is nothing to delete yet, so the way out has another name.
    expect(screen.queryByRole('button', { name: 'Delete meal' })).toBeNull();
    await press('Discard meal');
    expect(await screen.findByText('Discard this meal?')).toBeOnTheScreen();
    expect(screen.getByText('It is not in your diary yet.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Discard' })).toHaveStyle({ backgroundColor: palettes.light.danger });

    await press('Keep');
    expect(screen.queryByText('Discard this meal?')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add to diary' })).toBeEnabled();
    expect(draft.getState().draft.items).toMatchObject([{ name: 'Banana, raw' }]);
  });

  it('is dropped when discarding is confirmed, and the diary does not offer to go on with it', async () => {
    const { draft, meals } = await startMeal();
    await press('Discard meal');
    await press('Discard');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Add to diary' })).toBeNull();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
    expect(hasUnsavedWork(draft.getState())).toBe(false);
    expect(draft.getState().draft.items).toEqual([]);
    expect(await meals.all()).toEqual([]);
  });

  it('cannot be discarded while it is being saved, which would end in the diary all the same', async () => {
    const fixture = await startMeal();
    const saving = hold(fixture, 'INSERT');
    await press('Add to diary');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Discard meal' })).toBeDisabled());
    await press('Discard meal');
    expect(screen.queryByText('Discard this meal?')).toBeNull();

    await saving.letThrough();
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: /^Banana, raw, .* · 1 item$/ })).toBeOnTheScreen();
    expect(screen.queryByText('Discard this meal?')).toBeNull();
    expect(await fixture.meals.all()).toHaveLength(1);
  });

  it('can be discarded after saving it failed', async () => {
    const fixture = await startMeal();
    const saving = hold(fixture, 'INSERT');
    await press('Add to diary');
    announce.mockClear();
    await saving.letFail();
    expect(await screen.findByText('The meal could not be saved. Please try again.')).toBeOnTheScreen();
    // The words appear next to the button without a sound, so a screen reader is told.
    expect(announce.mock.calls).toEqual([['The meal could not be saved. Please try again.']]);

    await press('Discard meal');
    await press('Discard');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(await fixture.meals.all()).toEqual([]);
  });

  it('can be dropped after an analysis failed, when there is no food in it to remove', async () => {
    const { api, draft } = await openApp(CONSENTED);
    api.describe.mockRejectedValue(new MealApiError('offline', OFFLINE));
    await press('Log food');
    await press(/^Describe it/);
    await type('What did you have?', 'rice');
    await press('Continue');
    expect(await screen.findByText(OFFLINE)).toBeOnTheScreen();
    expect(screen.getByText('No food here yet')).toBeOnTheScreen();
    // What could be tried again counts as unfinished, and the diary would go on offering it.
    expect(hasUnsavedWork(draft.getState())).toBe(true);

    await press('Discard meal');
    await press('Discard');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
    expect(hasUnsavedWork(draft.getState())).toBe(false);
    expect(api.describe).toHaveBeenCalledTimes(1);
  });

  it('can be dropped while its analysis is on its way, and the answer then changes nothing', async () => {
    const { api, draft } = await openApp(CONSENTED);
    const answer = deferred<MealDraft>();
    api.describe.mockReturnValue(answer.promise);
    await press('Log food');
    await press(/^Describe it/);
    await type('What did you have?', 'rice');
    await press('Continue');
    expect(await screen.findByText('Working out what this is…')).toBeOnTheScreen();

    await press('Discard meal');
    await press('Discard');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();

    await act(async () => answer.resolve(analysis([RICE])));
    await aMomentPasses();
    expect(draft.getState()).toMatchObject({ busy: undefined, draft: { items: [] } });
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
  });

  it('has nothing to discard while it is empty', async () => {
    await openApp(ADULT, '/review');
    expect(await screen.findByText('No food here yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Discard meal' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete meal' })).toBeNull();
  });
});

describe('a saved meal', () => {
  it('opens as it was saved, and saves the changes in place', async () => {
    const { meals } = await openMeal();
    expect(screen.queryByRole('button', { name: 'Add to diary' })).toBeNull();
    expect(screen.getByLabelText('Meal name')).toHaveDisplayValue('Chicken and rice');
    expect(screen.getByRole('radio', { name: 'Lunch' })).toBeChecked();
    expect(screen.getByText('2 items')).toBeOnTheScreen();

    await press(/^Rice, about 100 g/);
    await press('10 grams more');
    // It is in the diary, so it can be deleted there. What can be discarded is only what was changed here.
    expect(screen.getByRole('button', { name: 'Delete meal' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Discard changes' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Discard meal' })).toBeNull();
    await press('Save changes');
    await waitUntilGone('Save changes');
    expect(await screen.findByRole('button', { name: 'Chicken and rice, about 308 kcal · 2 items' })).toBeOnTheScreen();
    // The same meal, not a copy next to it.
    expect(await meals.all()).toMatchObject([{ id: 'lunch', createdAt: LUNCH.createdAt, items: [{ name: 'Rice', grams: { likely: 110 } }, { name: 'Chicken' }] }]);
  });

  it('offers to discard its changes for as long as there are any', async () => {
    await openMeal();
    const discard = () => screen.queryByRole('button', { name: 'Discard changes' });
    expect(discard()).toBeNull();
    await type('Meal name', 'Late lunch');
    expect(discard()).toBeEnabled();
    await type('Meal name', 'Chicken and rice');
    expect(discard()).toBeNull();
  });

  it('is as it was saved after its changes were discarded, and the diary does not offer to go on with them', async () => {
    const { meals } = await openMeal();
    await type('Meal name', 'Late lunch');
    await press('Discard changes');
    expect(await screen.findByText('Discard your changes?')).toBeOnTheScreen();
    expect(screen.getByText('Your diary keeps the meal as it was saved.')).toBeOnTheScreen();
    await press('Keep them');
    expect(screen.getByLabelText('Meal name')).toHaveDisplayValue('Late lunch');

    await press('Discard changes');
    await press('Discard');
    await waitUntilGone('Save changes');
    expect(await screen.findByRole('button', { name: IN_DIARY })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
    expect(await meals.all()).toEqual([LUNCH]);
  });

  it('keeps its buttons in their places while it is being deleted', async () => {
    const fixture = await openMeal();
    await type('Meal name', 'Late lunch');
    const deleting = hold(fixture, 'DELETE');
    await press('Delete meal');
    await press('Delete');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete meal' })).toBeBusy());
    expect(screen.getByRole('button', { name: 'Discard changes' })).toBeDisabled();
    await deleting.letThrough();
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
  });

  it('is kept when deleting is cancelled', async () => {
    const { meals } = await openMeal();
    await press('Delete meal');
    expect(await screen.findByText('Delete this meal?')).toBeOnTheScreen();
    expect(screen.getByText('This cannot be undone.')).toBeOnTheScreen();

    await press('Cancel');
    expect(screen.queryByText('Delete this meal?')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeOnTheScreen();
    expect(await meals.all()).toHaveLength(1);
  });

  it('is removed, with its picture, when deleting is confirmed', async () => {
    const { meals, media } = await openApp(ADULT, '/', [{ ...LUNCH, photo: 'lunch.jpg' }]);
    await press(IN_DIARY);
    expect(await screen.findByLabelText('Your picture')).toBeOnTheScreen();

    await press('Delete meal');
    await press('Delete');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Chicken and rice/ })).toBeNull();
    expect(await meals.all()).toEqual([]);
    expect(media.deletePhoto).toHaveBeenCalledWith('lunch.jpg');
  });

  it.each<[string, (fixture: Awaited<ReturnType<typeof openMeal>>) => Promise<void>]>([
    [
      'were taken out one by one',
      async () => {
        for (const name of [/^Rice, about 100 g/, /^Chicken, about 100 g/]) {
          await press(name);
          await press('Remove');
        }
      },
    ],
    [
      'went with a correction',
      async ({ api }) => {
        api.revise.mockResolvedValue(analysis([]));
        await type('Something not right?', 'I had nothing after all');
        await press('Fix it');
      },
    ],
  ])('can be deleted after all its foods %s, and that ends in the diary as well', async (_how, empty) => {
    const fixture = await openMeal(CONSENTED);
    await empty(fixture);
    expect(await screen.findByText('No food left')).toBeOnTheScreen();
    await press('Delete meal');
    await press('Delete');
    await waitUntilGone('Delete meal');
    expect(screen).toHavePathname('/');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(await fixture.meals.all()).toEqual([]);
  });

  it('cannot be deleted while its changes are being saved', async () => {
    const fixture = await openMeal();
    await press(/^Rice, about 100 g/);
    await press('10 grams more');
    const saving = hold(fixture, 'INSERT');
    await press('Save changes');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete meal' })).toBeDisabled());
    await press('Delete meal');
    expect(screen.queryByText('Delete this meal?')).toBeNull();

    await saving.letThrough();
    await waitUntilGone('Save changes');
    expect(await screen.findByRole('button', { name: 'Chicken and rice, about 308 kcal · 2 items' })).toBeOnTheScreen();
    expect(screen.queryByText('Delete this meal?')).toBeNull();
  });

  it('is let go of when it is deleted, also with a change in it and after its screen was left', async () => {
    const fixture = await openMeal();
    await press(/^Rice, about 100 g/);
    await press('10 grams more');
    const deleting = hold(fixture, 'DELETE');
    await press('Delete meal');
    await press('Delete');
    await goBack();
    await waitUntilGone('Save changes');

    await deleting.letThrough();
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    // Going on with it would end in a save, and that would put it back.
    expect(screen.queryByRole('button', { name: UNFINISHED })).toBeNull();
    expect(hasUnsavedWork(fixture.draft.getState())).toBe(false);
    expect(await fixture.meals.all()).toEqual([]);
  });

  it('leaves another meal alone that was started while it was being deleted', async () => {
    const fixture = await openMeal();
    const deleting = hold(fixture, 'DELETE');
    await press('Delete meal');
    await press('Delete');
    await goBack();
    await waitUntilGone('Save changes');
    await press('Log food');
    await press(/^Search foods/);
    await type('Search foods', 'banana');
    await press(/^Banana, raw/);
    await screen.findByRole('button', { name: 'Add to diary' });

    // The diary is read anew once the deleting is over.
    const read = jest.spyOn(fixture.meals, 'forDays');
    await deleting.letThrough();
    await waitFor(() => expect(read).toHaveBeenCalled());
    expect(await fixture.meals.all()).toEqual([]);
    expect(screen.getByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await fixture.meals.all()).toMatchObject([{ items: [{ name: 'Banana, raw' }] }]);
  });

  it('cannot be saved while it is being deleted, which would put it back, and takes no food that would go with it', async () => {
    const fixture = await openMeal();
    expect(screen.getByRole('button', { name: 'Add another food' })).toBeEnabled();
    const deleting = hold(fixture, 'DELETE');
    await press('Delete meal');
    await press('Delete');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled());
    expect(screen.getByRole('button', { name: 'Add another food' })).toBeDisabled();
    await press('Save changes');

    await deleting.letThrough();
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: IN_DIARY })).toBeNull();
    expect(await fixture.meals.all()).toEqual([]);
  });
});

describe('a saved meal that could not be deleted', () => {
  const FAILED = 'Not everything was deleted';

  /** Confirms that the meal is to be deleted, and comes as far as the statement that is held back. */
  async function deleteLunch(kind: 'DELETE' | 'VACUUM') {
    const fixture = await openApp(ADULT, '/', [{ ...LUNCH, photo: 'lunch.jpg' }]);
    await press(IN_DIARY);
    const deleting = hold(fixture, kind);
    await press('Delete meal');
    await press('Delete');
    expect(screen.queryByText('Delete this meal?')).toBeNull();
    return { ...fixture, ...deleting };
  }

  it('is still in the diary, with its picture, and the app says that it did not work', async () => {
    const { letFail, meals, media } = await deleteLunch('DELETE');
    await letFail();
    expect(await screen.findByText(FAILED)).toBeOnTheScreen();
    expect(screen.getByText('Please try again.')).toBeOnTheScreen();

    await press('OK');
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
    await goBack();
    expect(await screen.findByRole('button', { name: IN_DIARY })).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([{ id: 'lunch', photo: 'lunch.jpg' }]);
    expect(media.deletePhoto).not.toHaveBeenCalled();
  });

  it('is gone from the diary, with its picture, when only the cleaning up after it did not work', async () => {
    const { letFail, meals, media } = await deleteLunch('VACUUM');
    await letFail();
    expect(await screen.findByText(FAILED)).toBeOnTheScreen();
    expect(media.deletePhoto).toHaveBeenCalledWith('lunch.jpg');

    await press('OK');
    await goBack();
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: IN_DIARY })).toBeNull();
    expect(await meals.all()).toEqual([]);
  });

  it.each(['DELETE', 'VACUUM'] as const)('can be deleted with a second try after a %s that failed', async (kind) => {
    const { letFail, meals } = await deleteLunch(kind);
    await letFail();
    await screen.findByText(FAILED);
    await press('OK');

    await press('Delete meal');
    await press('Delete');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(await meals.all()).toEqual([]);
  });

  it('is told to someone who has left the meal by then', async () => {
    const { letFail } = await deleteLunch('DELETE');
    await goBack();
    expect(await screen.findByRole('button', { name: IN_DIARY })).toBeOnTheScreen();

    await letFail();
    expect(await screen.findByText(FAILED)).toBeOnTheScreen();
    await press('OK');
    expect(screen.getByRole('button', { name: IN_DIARY })).toBeOnTheScreen();
  });
});
