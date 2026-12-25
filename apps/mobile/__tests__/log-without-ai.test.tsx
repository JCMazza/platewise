import { addDays, toDay } from '@platewise/core';
import { act, screen, waitFor } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AccessibilityInfo } from 'react-native';
import type { DiaryMeal } from '@/data/meal-repository';
import { deferred, food, meal } from './support/fakes';
import { ADULT, openApp, press, pressTwiceAtOnce, type, waitUntilGone } from './support/open-app';

// Logging food without AI: the search that works offline, typing the values in, and logging an
// earlier meal again. Nobody here has allowed AI analysis, and none of it may ask for that.

const TODAY = toDay(new Date());
const YESTERDAY = addDays(TODAY, -1);

/** The first match for "banana" in the food list that comes with the app, as each screen words it. */
const BANANA = {
  inSearch: 'Banana, raw, 1 banana (126 g) · 122 kcal',
  onCheckScreen: 'Banana, raw, 126 g · 122 kcal',
  inDiary: 'Banana, raw, 122 kcal · 1 item',
};

const PORRIDGE = meal('porridge', { day: YESTERDAY, title: 'Porridge', origin: 'text', items: [food('oats', 'Oats', 380), food('milk', 'Milk', 64)] });

/** What the lookup of a barcode says about a product whose calories cannot be right. */
const ODD_CALORIES = 'Compare the calories with the label: they do not fit the protein, carbs and fat.';

describe('searching', () => {
  it('finds a food, shows it for checking and puts it into the diary', async () => {
    const { api, meals, settings } = await openApp(ADULT);
    await press('Log food');
    await press(/^Search foods/);
    await type('Search foods', 'banana');
    await press(BANANA.inSearch);

    expect(await screen.findByRole('button', { name: BANANA.onCheckScreen })).toBeOnTheScreen();
    expect(screen.getByText('USDA: Banana, raw')).toBeOnTheScreen();
    expect(screen.getByText('1 item')).toBeOnTheScreen();
    expect(screen.getByLabelText('122 kcal')).toBeOnTheScreen();

    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: BANANA.inDiary })).toBeOnTheScreen();
    expect(screen.getByLabelText('122 kcal, 1 meal')).toBeOnTheScreen();
    expect(screen.queryByText('Nothing logged yet')).toBeNull();

    expect(await meals.all()).toMatchObject([
      { day: TODAY, title: 'Banana, raw', origin: 'search', items: [{ name: 'Banana, raw', grams: { low: 126, likely: 126, high: 126 }, source: { kind: 'usda' } }] },
    ]);
    // The no-break spaces between numbers and their units are for the screen. What is stored has none.
    expect(JSON.stringify(await meals.all())).not.toContain('\u00a0');
    // All of it without AI: nothing was sent and nothing was asked.
    expect(api.scan).not.toHaveBeenCalled();
    expect(api.describe).not.toHaveBeenCalled();
    expect(api.revise).not.toHaveBeenCalled();
    expect((await settings.load()).aiConsent).toBeNull();
  });

  it('says how many foods it knows before anything is typed, so nobody takes it for all there are', async () => {
    await openApp(ADULT);
    await press('Log food');
    await press(/^Search foods/);
    const hint = await screen.findByText(/^Works offline\. A starter set of about \S+ foods\.$/);
    expect(screen.queryByText('Foods')).toBeNull();

    const catalogue = JSON.parse(readFileSync(resolve(__dirname, '../../../packages/core/src/catalog/usda.data.json'), 'utf8')) as unknown[];
    const inHundreds = Math.round(catalogue.length / 100) * 100;
    expect(hint).toHaveTextContent(new RegExp(` about ${inHundreds.toLocaleString()} foods`));
  });

  it('offers to enter a food that it does not know, and says nothing of AI to somebody who has not allowed it', async () => {
    await openApp(ADULT);
    await press('Log food');
    await press(/^Search foods/);
    await type('Search foods', 'qqqq');
    expect(await screen.findByText('No match for “qqqq”')).toBeOnTheScreen();
    expect(screen.getByText('Try a simpler word, or enter it yourself.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Describe it' })).toBeNull();

    await press('Enter it yourself');
    expect(await screen.findByLabelText('Name')).toHaveDisplayValue('qqqq');
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
  });
});

describe('searching with a screen reader', () => {
  // The results come up below the field that is being typed in, so they are said out loud.
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');

  beforeEach(() => {
    announce.mockClear();
  });

  /** Nobody types for this long, on the clock of the app. */
  const pause = (ms: number) =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });

  const openSearch = async (diary = [PORRIDGE]) => {
    const fixture = await openApp(ADULT, '/', diary);
    await press('Log food');
    await press(/^Search foods/);
    await screen.findByLabelText('Search foods');
    return fixture;
  };

  it('says what was found once the typing pauses, and nothing while it goes on', async () => {
    await openSearch();
    await type('Search foods', 'qqqq');
    expect(await screen.findByText('No match for “qqqq”')).toBeOnTheScreen();
    await pause(400);
    expect(announce).not.toHaveBeenCalled();

    // The next word comes before the pause is over, so nothing is ever said about the first.
    await type('Search foods', 'kumquat');
    await pause(600);
    expect(announce).not.toHaveBeenCalled();

    await pause(200);
    expect(screen.getByRole('button', { name: /^Kumquat, raw/ })).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Found 1\u00a0food');

    // Said once: more time changes nothing.
    await pause(2000);
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('waits for the pause after every key, also one that leaves the results as they are', async () => {
    await openSearch();
    await type('Search foods', 'kumquat');
    await pause(500);
    await type('Search foods', 'kumquat ');
    await pause(500);
    expect(announce).not.toHaveBeenCalled();

    await pause(300);
    expect(announce.mock.calls).toEqual([['Found 1\u00a0food']]);
  });

  it('says that nothing matches', async () => {
    await openSearch();
    await type('Search foods', 'qqqq');
    await pause(1000);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('No match for qqqq');
  });

  it('counts the earlier meals as well as the foods', async () => {
    await openSearch([PORRIDGE, meal('bread', { day: YESTERDAY, title: 'Banana bread' })]);
    await type('Search foods', 'porr');
    await pause(1000);
    expect(announce).toHaveBeenLastCalledWith('Found 1\u00a0meal you had before');

    await type('Search foods', 'banana');
    await pause(1000);
    const foods = screen.getAllByHintText('Adds it to your meal');
    expect(foods.length).toBeGreaterThan(1);
    expect(announce).toHaveBeenLastCalledWith(`Found 1\u00a0meal you had before and ${foods.length}\u00a0foods`);
    expect(announce).toHaveBeenCalledTimes(2);
  });

  it('waits until the diary has answered for the words as well', async () => {
    const { meals } = await openSearch();
    // Until then the earlier meals on the screen are still those from before these words.
    const answer = deferred<DiaryMeal[]>();
    jest.spyOn(meals, 'recent').mockReturnValueOnce(answer.promise);
    await type('Search foods', 'qqqq');
    await pause(1000);
    expect(announce).not.toHaveBeenCalled();

    await act(async () => answer.resolve([]));
    await pause(1000);
    expect(announce.mock.calls).toEqual([['No match for qqqq']]);
  });

  it('says nothing about a field that was emptied', async () => {
    await openSearch();
    await type('Search foods', 'banana');
    await pause(300);
    await type('Search foods', '');
    await pause(2000);
    expect(announce).not.toHaveBeenCalled();
  });
});

describe('entering it yourself', () => {
  const openForm = async () => {
    const fixture = await openApp(ADULT);
    await press('Log food');
    await press(/^Enter it yourself/);
    await screen.findByLabelText('Name');
    return fixture;
  };

  it('needs a name and the calories', async () => {
    await openForm();
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();

    await type('Name', 'Pie');
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();

    await type('Calories (kcal)', '412');
    expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled();

    await type('Name', '   ');
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
  });

  it.each(['Calories (kcal)', 'Protein (g), optional', 'Carbs (g), optional', 'Fat (g), optional', 'Weight of the portion (g), optional'])(
    'asks for a number in “%s”',
    async (field) => {
      await openForm();
      await type('Name', 'Pie');
      await type('Calories (kcal)', '412');

      await type(field, 'a lot');
      expect(await screen.findByText('Please enter a number')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();

      await type(field, '12,5');
      expect(screen.queryByText('Please enter a number')).toBeNull();
      expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled();
    },
  );

  it('does not take a portion that weighs nothing', async () => {
    await openForm();
    await type('Name', 'Pie');
    await type('Calories (kcal)', '412');
    await type('Weight of the portion (g), optional', '0');
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();

    await type('Weight of the portion (g), optional', '150');
    expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled();
  });

  it('keeps the values as typed, for one portion', async () => {
    const { meals } = await openForm();
    await type('Name', ' Grandma’s pie ');
    await type('Calories (kcal)', '412');
    await type('Protein (g), optional', '6');
    await type('Carbs (g), optional', '50');
    await type('Fat (g), optional', '21');
    await press('Add');

    expect(await screen.findByRole('button', { name: 'Grandma’s pie, 1 portion · 412 kcal' })).toBeOnTheScreen();
    expect(screen.getByText('Entered by you')).toBeOnTheScreen();
    expect(screen.getByLabelText('412 kcal')).toBeOnTheScreen();
    expect(screen.getByLabelText('Protein 6 g')).toBeOnTheScreen();
    expect(screen.getByLabelText('Carbs 50 g')).toBeOnTheScreen();
    expect(screen.getByLabelText('Fat 21 g')).toBeOnTheScreen();

    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: 'Grandma’s pie, 412 kcal · 1 item' })).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([
      {
        title: 'Grandma’s pie',
        origin: 'manual',
        items: [{ name: 'Grandma’s pie', weightUnknown: true, per100g: { kcal: 412, protein: 6, carbs: 50, fat: 21 }, source: { kind: 'custom' } }],
      },
    ]);
  });

  // The way the app writes the number itself, and the way a phone in German does.
  it.each(['1,200', '1.200'])('logs 1200 kcal for calories typed as “%s”', async (typed) => {
    const { meals } = await openForm();
    await type('Name', 'Pizza at the station');
    await type('Calories (kcal)', typed);
    await press('Add');
    expect(await screen.findByRole('button', { name: /^Pizza at the station, 1 portion · 1.200 kcal$/ })).toBeOnTheScreen();

    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: /^Pizza at the station, 1.200 kcal · 1 item$/ })).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([{ items: [{ per100g: { kcal: 1200 } }] }]);
  });

  it('shows the portion in grams when its weight is given', async () => {
    const { meals } = await openForm();
    await type('Name', 'Lentil soup');
    await type('Calories (kcal)', '180');
    await type('Weight of the portion (g), optional', '300');
    await press('Add');

    expect(await screen.findByRole('button', { name: 'Lentil soup, 300 g · 180 kcal' })).toBeOnTheScreen();
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: 'Lentil soup, 180 kcal · 1 item' })).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([{ items: [{ grams: { likely: 300 }, per100g: { kcal: 60 } }] }]);
  });
});

describe('typing the number of a barcode', () => {
  it('looks up the same product when the phone types the digits of another script', async () => {
    const { barcodes } = await openApp(ADULT, '/barcode');
    barcodes.find.mockResolvedValue(food('spread', 'Hazelnut spread'));
    // 3017620422003 in Arabic digits. The first seven of them are not a number that could be looked up.
    await type('Or type the number', '\u0663\u0660\u0661\u0667\u0666\u0662\u0660');
    expect(screen.getByRole('button', { name: 'Look up' })).toBeDisabled();

    await type('Or type the number', '\u0663\u0660\u0661\u0667\u0666\u0662\u0660\u0664\u0662\u0662\u0660\u0660\u0663');
    await press('Look up');
    expect(await screen.findByRole('button', { name: /^Hazelnut spread, / })).toBeOnTheScreen();
    expect(barcodes.find.mock.calls).toEqual([['3017620422003']]);
  });

  it('says what does not fit in the entry of a product, until the value on its label is typed', async () => {
    const { barcodes } = await openApp(ADULT, '/barcode');
    const spread = food('spread', 'Hazelnut spread');
    const source = { kind: 'open-food-facts', barcode: '3017620422003', name: spread.name } as const;
    barcodes.find.mockResolvedValue({ ...spread, source, confidence: 'low', assumption: ODD_CALORIES });
    await type('Or type the number', source.barcode);
    await press('Look up');
    expect(await screen.findByText('Please check')).toBeOnTheScreen();
    expect(screen.getByText(ODD_CALORIES)).toBeOnTheScreen();
    // The barcode says which product it is, so there is no doubt about its name.
    expect(screen.queryByText(/Hard to tell from here/)).toBeNull();

    await press(/^Hazelnut spread, /);
    await press('Change calories and macros');
    await type('Calories (kcal)', '538');
    expect(screen.queryByText('Please check')).toBeNull();
    expect(screen.queryByText(ODD_CALORIES)).toBeNull();
  });
});

// A busy phone takes a moment to leave the screen, and the second of two quick taps still reaches it.
describe('two quick taps', () => {
  it('add a food of the search once', async () => {
    await openApp(ADULT);
    await press('Log food');
    await press(/^Search foods/);
    await type('Search foods', 'banana');
    await pressTwiceAtOnce(BANANA.inSearch);
    expect(await screen.findByText('1 item')).toBeOnTheScreen();
  });

  it('add the foods of an earlier meal once', async () => {
    await openApp(ADULT, '/', [PORRIDGE]);
    await press('Log food');
    await pressTwiceAtOnce('Porridge');
    expect(await screen.findByText('2 items')).toBeOnTheScreen();
  });

  it('add typed values once', async () => {
    await openApp(ADULT);
    await press('Log food');
    await press(/^Enter it yourself/);
    await type('Name', 'Pie');
    await type('Calories (kcal)', '412');
    await pressTwiceAtOnce('Add');
    expect(await screen.findByText('1 item')).toBeOnTheScreen();
  });
});

describe('logging an earlier meal again', () => {
  it('logs it for today from the empty diary', async () => {
    const { meals } = await openApp(ADULT, '/', [PORRIDGE]);
    expect(await screen.findByText('Log something you had before, or add something new.')).toBeOnTheScreen();
    await press('Porridge');

    // Nothing is saved before it was checked.
    expect(await screen.findByRole('button', { name: 'Add to diary' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Meal name')).toHaveDisplayValue('Porridge');
    expect(screen.getByRole('button', { name: /^Oats, about 100 g · 380 kcal/ })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Milk, about 100 g · 64 kcal/ })).toBeOnTheScreen();
    expect(await meals.all()).toHaveLength(1);

    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: 'Porridge, about 444 kcal · 2 items' })).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([
      { id: 'porridge', day: YESTERDAY },
      { day: TODAY, title: 'Porridge', origin: 'text', items: [{ name: 'Oats' }, { name: 'Milk' }] },
    ]);
  });

  it('offers it with the ways to log food', async () => {
    const { draft } = await openApp(ADULT, '/', [PORRIDGE]);
    await press('Log food');
    expect(await screen.findByText('Log again')).toBeOnTheScreen();
    await press('Porridge');

    expect(await screen.findByRole('button', { name: 'Add to diary' })).toBeOnTheScreen();
    expect(screen.getByText('2 items')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Oats, about 100 g/ })).toBeOnTheScreen();
    expect(draft.getState().draft.day).toBe(TODAY);
  });

  it('offers the latest three from the empty diary, and five with the ways to log food', async () => {
    const earlier = Array.from({ length: 6 }, (_, index) =>
      meal(`m${index}`, { day: YESTERDAY, title: `Meal of ${8 + index} o’clock`, createdAt: `2026-12-01T${String(8 + index).padStart(2, '0')}:00:00.000Z` }),
    );
    await openApp(ADULT, '/', earlier);
    const latest = ['Meal of 13 o’clock', 'Meal of 12 o’clock', 'Meal of 11 o’clock', 'Meal of 10 o’clock', 'Meal of 9 o’clock'];
    const offered = () => screen.getAllByRole('button', { name: /^Meal of \d+ o’clock$/ }).map((row) => row.props.accessibilityLabel as string);
    expect(await screen.findByText('Log again')).toBeOnTheScreen();
    expect(offered()).toEqual(latest.slice(0, 3));

    await press('Log food');
    await screen.findByRole('button', { name: /^Search foods/ });
    expect(offered()).toEqual(latest);
  });

  it('offers a meal as soon as it is in the diary', async () => {
    await openApp(ADULT, '/', [PORRIDGE]);
    await press('Log food');
    expect(await screen.findByRole('button', { name: 'Porridge' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Banana, raw' })).toBeNull();
    await press(/^Search foods/);
    await type('Search foods', 'banana');
    await press(BANANA.inSearch);
    await press('Add to diary');
    await waitUntilGone('Add to diary');

    await press('Log food');
    expect(await screen.findByRole('button', { name: 'Banana, raw' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Porridge' })).toBeOnTheScreen();
  });

  it('finds it by name in the search', async () => {
    await openApp(ADULT, '/', [PORRIDGE]);
    await press('Log food');
    await press(/^Search foods/);
    expect(await screen.findByText('You had before')).toBeOnTheScreen();

    // Earlier meals are searched by their name, foods by the food list.
    await type('Search foods', 'banana');
    await waitFor(() => expect(screen.queryByText('You had before')).toBeNull());
    expect(screen.getByRole('button', { name: BANANA.inSearch })).toBeOnTheScreen();

    await type('Search foods', 'porr');
    await press('Porridge');
    expect(await screen.findByRole('button', { name: /^Milk, about 100 g/ })).toBeOnTheScreen();
    expect(screen.getByText('2 items')).toBeOnTheScreen();
  });

  it('gives it the name it had, unless it is added to another meal', async () => {
    await openApp(ADULT, '/', [PORRIDGE]);
    await press('Log food');
    await press('Porridge');
    expect(await screen.findByLabelText('Meal name')).toHaveDisplayValue('Porridge');
    await press('Add another food');
    await press('Porridge');
    expect(await screen.findByText('4 items')).toBeOnTheScreen();
    expect(screen.getByLabelText('Meal name')).toHaveDisplayValue('Porridge');
  });

  it('adds its foods to a meal that is being put together', async () => {
    const { meals } = await openApp(ADULT, '/', [PORRIDGE]);
    await press('Log food');
    await press(/^Search foods/);
    await type('Search foods', 'banana');
    await press(BANANA.inSearch);
    await press('Add another food');
    await press('Porridge');

    expect(await screen.findByText('3 items')).toBeOnTheScreen();
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: /· 3 items$/ })).toBeOnTheScreen();
    expect((await meals.forDays(TODAY, TODAY))[0]?.items.map((item) => item.name)).toEqual(['Banana, raw', 'Oats', 'Milk']);
  });
});
