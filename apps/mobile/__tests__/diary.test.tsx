import { addDays, dayToDate, mealOriginSchema, toDay, type Day } from '@platewise/core';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, Dimensions, ScrollView, StyleSheet, type ScrollViewInstance, type ViewStyle } from 'react-native';
import type { TestInstance } from 'test-renderer';
import type { DiaryMeal } from '@/data/meal-repository';
import { palettes, radius, space, TOUCH } from '@/ui/theme';
import { deferred, food, meal } from './support/fakes';
import { ADULT, aMomentPasses, goBack, openApp, openTab, press, type } from './support/open-app';

// The diary of one day: the heading that says which day it is, the strip of days, the offer to go
// on with a meal, and the number the day adds up to. Moving between days is in navigation.test.tsx.
// Dates are written by the phone, in its language, so the tests ask the phone for them as the app does.

const TODAY = toDay(new Date());
const YESTERDAY = addDays(TODAY, -1);
const TWO_DAYS_AGO = addDays(TODAY, -2);
const TARGET = { kcal: 2000, protein: 100, carbs: 250, fat: 67, fiber: 28, origin: 'manual' } as const;

const written = (day: Day, parts: Intl.DateTimeFormatOptions) => dayToDate(day).toLocaleDateString(undefined, parts);
const fullDate = (day: Day) => written(day, { weekday: 'long', day: 'numeric', month: 'long' });
const dayAndMonth = (day: Day) => written(day, { day: 'numeric', month: 'long' });
const weekday = (day: Day) => written(day, { weekday: 'long' });
const shortDate = (day: Day) => written(day, { weekday: 'short', day: 'numeric', month: 'short' });

/** What a screen reader is told in so many words, next to what it reads from the screen. */
const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');

const styleOf = (view: TestInstance): ViewStyle => StyleSheet.flatten<ViewStyle>(view.props.style) ?? {};

describe('the heading of a day', () => {
  it('calls today by its name, over the full date', async () => {
    await openApp(ADULT);
    expect(await screen.findByRole('header', { name: 'Today' })).toBeOnTheScreen();
    expect(screen.getByText(fullDate(TODAY))).toBeOnTheScreen();
  });

  it('says each thing once on an earlier day: a name or the weekday, over day and month', async () => {
    await openApp(ADULT);
    await press('Previous day');
    expect(await screen.findByRole('header', { name: 'Yesterday' })).toBeOnTheScreen();
    expect(screen.getByText(dayAndMonth(YESTERDAY))).toBeOnTheScreen();
    expect(screen.queryByText(fullDate(YESTERDAY))).toBeNull();

    await press('Previous day');
    expect(await screen.findByRole('header', { name: weekday(TWO_DAYS_AGO) })).toBeOnTheScreen();
    expect(screen.getByText(dayAndMonth(TWO_DAYS_AGO))).toBeOnTheScreen();
    // Neither the short date nor the full one: both would repeat what the two lines already say.
    expect(screen.queryByText(shortDate(TWO_DAYS_AGO))).toBeNull();
    expect(screen.queryByText(fullDate(TWO_DAYS_AGO))).toBeNull();
    expect(await screen.findByText('Nothing logged this day')).toBeOnTheScreen();
  });

  // A second line under the heading would push the strip of days down, just when a day is picked.
  it.each([
    ['today', 0],
    ['yesterday', 1],
    ['an older day', 2],
  ])('keeps the name and the date of %s on one line each', async (_name, daysBack) => {
    await openApp(ADULT);
    await screen.findByText('Nothing logged yet');
    for (let step = 0; step < daysBack; step++) await press('Previous day');
    const day = addDays(TODAY, -daysBack);

    const date = await screen.findByText(daysBack === 0 ? fullDate(day) : dayAndMonth(day));
    expect(date).toHaveProp('numberOfLines', 1);
    expect(date).toHaveProp('adjustsFontSizeToFit', true);
    expect(screen.getByRole('header', { name: daysBack === 2 ? weekday(day) : /^(Today|Yesterday)$/ })).toHaveProp('numberOfLines', 1);
    expect(await screen.findByText(daysBack === 0 ? 'Nothing logged yet' : 'Nothing logged this day')).toBeOnTheScreen();
  });
});

describe('the heading with a way back to today', () => {
  // With large text that button is a little taller than the round ones, and the line would grow with it.
  it('is as high as it is on the day itself, so nothing below it moves', async () => {
    await openApp(ADULT);
    await press('Previous day');
    const back = await screen.findByRole('button', { name: 'Today' });
    expect(back.parent).toHaveStyle({ height: TOUCH, justifyContent: 'center' });
    expect(screen.getByRole('button', { name: 'Previous day' })).toHaveStyle({ height: TOUCH });
  });
});

describe('the heading with large text', () => {
  const WINDOW = Dimensions.get('window');
  afterEach(() => act(async () => Dimensions.set({ window: WINDOW, screen: Dimensions.get('screen') })));

  // Beside the buttons there would be so little room left that it shrinks, for the very people who asked for larger text.
  it.each([
    [360, 1, 'beside'],
    [360, 1.3, 'beside'],
    [360, 1.5, 'above'],
    [411, 1.3, 'beside'],
    [411, 2, 'above'],
  ])('on a phone %d wide with text at %d times its size stands %s the buttons', async (width, fontScale, place) => {
    Dimensions.set({ window: { ...WINDOW, width, fontScale }, screen: Dimensions.get('screen') });
    await openApp(ADULT);
    const heading = (await screen.findByRole('header', { name: 'Today' })).parent!;
    const row = styleOf(heading.parent!);
    expect(row.flexDirection).toBe('row');
    expect([row.flexWrap, styleOf(heading).width, styleOf(heading).flex]).toEqual(place === 'above' ? ['wrap', '100%', undefined] : [undefined, undefined, 1]);
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
  });
});

// Jest lays nothing out, so no page is ever scrolled in a test. What these tests see is what the page is asked to do.
describe('the place on the page', () => {
  const DIARY = [meal('t', { day: TODAY }), meal('y', { day: YESTERDAY })];
  /** One function for every scroll view there is in a test. */
  const scrollTo = jest.spyOn(ScrollView.prototype as ScrollViewInstance, 'scrollTo');
  const JUMP_TO_THE_TOP = [[{ y: 0, animated: false }]];

  it('is the top of a day that was opened from Trends', async () => {
    await openApp(ADULT, '/', DIARY);
    expect(await screen.findByText('Meal t')).toBeOnTheScreen();
    await openTab('Trends');
    await press('Yesterday, 100 kcal');
    scrollTo.mockClear();
    await press('Open this day');
    expect(await screen.findByText('Meal y')).toBeOnTheScreen();
    expect(scrollTo.mock.calls).toEqual(JUMP_TO_THE_TOP);
  });

  it('is the top of the day that a meal was moved to', async () => {
    await openApp(ADULT, '/', [DIARY[0]!]);
    await press(/^Meal t/);
    await press('A day earlier');
    scrollTo.mockClear();
    await press('Save changes');
    expect(await screen.findByRole('header', { name: 'Yesterday' })).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: /^Meal t/ })).toBeOnTheScreen();
    expect(scrollTo.mock.calls).toEqual(JUMP_TO_THE_TOP);
  });

  it('stays what it was when the diary comes back on the same day', async () => {
    await openApp(ADULT, '/', DIARY);
    expect(await screen.findByText('Meal t')).toBeOnTheScreen();
    scrollTo.mockClear();
    await openTab('Trends');
    expect(await screen.findByText('Today: 100 kcal')).toBeOnTheScreen();
    await openTab('Diary');
    await aMomentPasses();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it.each([
    ['Diary', '/', 'Meal t'],
    ['Trends', '/trends', 'Today: 100 kcal'],
    ['Settings', '/settings', 'Daily target'],
  ] as const)('is the top again when %s is pressed while it is open', async (tab, url, text) => {
    await openApp(ADULT, url, DIARY);
    expect(await screen.findByText(text)).toBeOnTheScreen();
    await aMomentPasses();
    scrollTo.mockClear();
    await openTab(tab);
    await aMomentPasses();
    expect(scrollTo.mock.calls).toEqual([[{ y: 0, animated: true }]]);
  });
});

describe('a day that is still being read', () => {
  it('leaves the day before on the screen, and does not say that nothing was logged', async () => {
    const YESTERDAYS = [meal('y', { day: YESTERDAY, items: [food('a', 'A', 250)] })];
    const { meals } = await openApp(ADULT, '/', [meal('t', { day: TODAY }), ...YESTERDAYS]);
    expect(await screen.findByText('Meal t')).toBeOnTheScreen();
    const reading = deferred<DiaryMeal[]>();
    const read = meals.forDays.bind(meals);
    jest.spyOn(meals, 'forDays').mockImplementation((from, to) => (from === YESTERDAY && to === YESTERDAY ? reading.promise : read(from, to)));

    await press('Previous day');
    expect(screen.getByRole('header', { name: 'Yesterday' })).toBeOnTheScreen();
    expect(screen.getByText('Meal t')).toBeOnTheScreen();
    expect(screen.queryByText(/^Nothing logged/)).toBeNull();

    await act(async () => reading.resolve(YESTERDAYS));
    expect(await screen.findByText('Meal y')).toBeOnTheScreen();
    expect(screen.getByLabelText('250 kcal, 1 meal')).toBeOnTheScreen();
    expect(screen.queryByText('Meal t')).toBeNull();
  });
});

describe('the buttons beside the heading', () => {
  it('say which day they lead to', async () => {
    await openApp(ADULT);
    await screen.findByText('Nothing logged yet');
    announce.mockClear();

    await press('Previous day');
    expect(announce.mock.calls).toEqual([[`Yesterday, ${dayAndMonth(YESTERDAY)}`]]);

    await press('Previous day');
    expect(announce).toHaveBeenLastCalledWith(`${weekday(TWO_DAYS_AGO)}, ${dayAndMonth(TWO_DAYS_AGO)}`);

    await press('Next day');
    expect(announce).toHaveBeenLastCalledWith(`Yesterday, ${dayAndMonth(YESTERDAY)}`);

    await press('Today');
    expect(announce).toHaveBeenLastCalledWith(`Today, ${fullDate(TODAY)}`);
    expect(announce).toHaveBeenCalledTimes(4);
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
  });

  it('leave a day of the strip to say for itself that it is picked', async () => {
    await openApp(ADULT);
    await screen.findByText('Nothing logged yet');
    announce.mockClear();

    await fireEvent.press(screen.getByRole('button', { name: /^Yesterday, / }));
    expect(await screen.findByText('Nothing logged this day')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Yesterday, / })).toBeSelected();
    expect(announce).not.toHaveBeenCalled();
  });
});

describe('the Diary tab while the diary is showing', () => {
  it('says that it leads back to today, in the words of the Today button', async () => {
    await openApp(ADULT);
    await press('Previous day');
    expect(await screen.findByText('Nothing logged this day')).toBeOnTheScreen();
    announce.mockClear();

    await openTab('Diary');
    expect(announce.mock.calls).toEqual([[`Today, ${fullDate(TODAY)}`]]);
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
  });

  it('says nothing while the day stays the same', async () => {
    await openApp(ADULT);
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    announce.mockClear();
    await openTab('Diary');
    expect(announce).not.toHaveBeenCalled();

    // Back from another tab the diary is on the day it was left on.
    await press('Previous day');
    expect(await screen.findByText('Nothing logged this day')).toBeOnTheScreen();
    announce.mockClear();
    await openTab('Trends');
    expect(await screen.findByText('Nothing to show yet')).toBeOnTheScreen();
    await openTab('Diary');
    expect(await screen.findByRole('header', { name: 'Yesterday' })).toBeOnTheScreen();
    expect(announce).not.toHaveBeenCalled();
  });
});

describe('the strip of days', () => {
  const WINDOW = Dimensions.get('window');
  afterEach(() => Dimensions.set({ window: WINDOW, screen: Dimensions.get('screen') }));

  // Worked out from the styles the way the phone does it, because the tests have no layout.
  it.each([
    [320, 40],
    [360, TOUCH],
    [411.43, TOUCH],
    [800, TOUCH],
  ])('on a screen %d wide ends its circles where the cards end, and gives a finger at least %d for each day', async (width, leastForAFinger) => {
    Dimensions.set({ window: { ...WINDOW, width }, screen: Dimensions.get('screen') });
    await openApp(ADULT);
    const strip = (await screen.findByRole('button', { name: /^Today, .+, nothing logged$/ })).parent!;
    const days = within(strip).getAllByRole('button').map(styleOf);
    expect(days).toHaveLength(7);

    const content = Math.min(width, 640) - 2 * space.screen;
    const start = Number(styleOf(strip).marginHorizontal);
    const dayWidth = (content - 2 * start) / 7;
    expect(dayWidth).toBeGreaterThanOrEqual(leastForAFinger);
    const paddings = days.map(({ paddingLeft, paddingRight }) => [Number(paddingLeft), Number(paddingRight)] as const);
    // Only days with as much padding as the others come out as wide as the others.
    for (const [index, [left, right]] of paddings.entries()) {
      expect(days[index]).toMatchObject({ flex: 1, alignItems: 'center' });
      expect(left + right).toBeCloseTo(paddings[0]![0] + paddings[0]![1]);
    }

    const circles = paddings.map(([left, right], index) => start + index * dayWidth + left + (dayWidth - left - right - 40) / 2);
    expect(circles[0]).toBeCloseTo(0);
    expect(circles[6]! + 40).toBeCloseTo(content);
    for (const [index, circle] of circles.entries()) {
      expect(circle).toBeCloseTo((index * (content - 40)) / 6);
      // All of a circle belongs to its own day. A tap at its edge would otherwise pick the day next to it.
      expect(circle).toBeGreaterThanOrEqual(start + index * dayWidth - 0.001);
      expect(circle + 40).toBeLessThanOrEqual(start + (index + 1) * dayWidth + 0.001);
    }
  });

  // A view that only lays out its children is dropped on the phone, and a name or a role with it.
  it('carries no name or role that would never reach the phone', async () => {
    await openApp(ADULT);
    const today = await screen.findByRole('button', { name: /^Today, .+, nothing logged$/ });
    expect(today.parent).not.toHaveProp('accessibilityLabel');
    expect(today.parent).not.toHaveProp('accessibilityRole');
    expect(today).toBeSelected();
  });

  // Android drops a view that has neither children nor a colour. Once it gets a colour it is back with that alone,
  // so a dot whose colour came with the entries was a square.
  it('has the same round dot under every day, which only a day with entries lets see', async () => {
    await openApp(ADULT, '/', [meal('y', { day: YESTERDAY })]);
    const yesterday = await screen.findByRole('button', { name: /^Yesterday, .+, has entries$/ });
    const days = within(yesterday.parent!).getAllByRole('button');
    expect(days).toHaveLength(7);
    for (const day of days) {
      const { opacity, ...dot } = styleOf(day.children.at(-1) as TestInstance);
      expect(dot).toEqual({ width: 6, height: 6, borderRadius: radius.full, backgroundColor: palettes.light.primary });
      expect(opacity).toBe(day === yesterday ? 1 : 0);
    }
  });
});

describe('the offer to go on with an unfinished meal', () => {
  const UNFINISHED = 'Unfinished meal, Not saved yet. Tap to continue.';
  /** The clock that stands for a meal on its way, under the name an iPhone has for it: these tests run the app as an iPhone does. */
  const clocksIn = (view: TestInstance) => view.queryAll((node) => node.props.name === 'clock.arrow.circlepath');

  it('has its icon in the row, beside the two lines', async () => {
    await openApp(ADULT);
    await press('Log food');
    await press(/^Search foods/);
    await type('Search foods', 'banana');
    await press(/^Banana, raw/);
    await screen.findByRole('button', { name: 'Add to diary' });
    await goBack();
    await goBack();

    // In the row the icon is centred on the two lines. Beside the row it would sit at the top of the notice.
    const row = await screen.findByRole('button', { name: UNFINISHED });
    expect(clocksIn(row)).toHaveLength(1);
    expect(clocksIn(row.parent!.parent!)).toHaveLength(1);
  });
});

describe('the number of a day', () => {
  const DAY_OF_1364 = [meal('x', { day: TODAY, items: [food('a', 'A', 1364)] })];

  it('is 0 without meals, and leaves it to the card below to say that there are none', async () => {
    await openApp(ADULT);
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    const numbers = screen.getByLabelText('0 kcal, 0 meals');
    expect(within(numbers).getByText('Logged')).toBeOnTheScreen();
    expect(within(numbers).getByText('0')).toBeOnTheScreen();
    expect(screen.getAllByText(/^Nothing logged/)).toHaveLength(1);
  });

  it('stays whole on one line, and shrinks before it would be cut', async () => {
    await openApp(ADULT, '/', DAY_OF_1364);
    await screen.findByLabelText(/^1.364 kcal, 1 meal$/);
    const number = screen.getByText(/^1.364$/);
    expect(number).toHaveProp('numberOfLines', 1);
    expect(number).toHaveProp('adjustsFontSizeToFit', true);
  });

  // The same for both, so the card also looks the same right after a target is set as when the app is opened with one.
  it.each([
    ['the offer of a target', null, /^1.364 kcal, 1 meal$/],
    ['the ring', TARGET, /^1.364 kcal of about 2.000 kcal, 1 meal$/],
  ])('lets %s move below it on a narrow phone or with large text', async (_name, target, label) => {
    await openApp({ ...ADULT, target }, '/', DAY_OF_1364);
    const numbers = await screen.findByLabelText(label);
    // The row wraps, and the numbers ask for the width of their words instead of what is left beside them.
    expect(numbers.parent).toHaveStyle({ flexDirection: 'row', flexWrap: 'wrap' });
    expect(numbers).toHaveStyle({ flexGrow: 1 });
    expect(styleOf(numbers).flex).toBeUndefined();
    expect(styleOf(numbers).flexBasis).toBeUndefined();
  });

  it('gets more room beside it from an offer that grows less with the text size than other words', async () => {
    await openApp(ADULT, '/', DAY_OF_1364);
    expect(await screen.findByText('Set a target')).toHaveProp('maxFontSizeMultiplier', 1.2);
  });

  // 145.5 kcal reads as 146. Five of them are 727.5, which nobody could follow from what is on the screen.
  it('is the sum of the meals as they read on the screen, and each meal that of its foods', async () => {
    const buns = (count: number) => Array.from({ length: count }, (_, index) => food(`bun-${index}`, 'Bun', 145.5));
    const twoSlots = [
      meal('breakfast', { day: TODAY, slot: 'breakfast', title: 'Buns', items: buns(2) }),
      meal('snack-1', { day: TODAY, slot: 'snack', title: 'One bun', items: buns(1) }),
      meal('snack-2', { day: TODAY, slot: 'snack', title: 'Two buns', items: buns(2) }),
    ];
    await openApp(ADULT, '/', twoSlots);
    expect(await screen.findByLabelText('730 kcal, 3 meals')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Buns, about 292 kcal · 2 items' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'One bun, about 146 kcal · 1 item' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Two buns, about 292 kcal · 2 items' })).toBeOnTheScreen();
    // The slots add up the same way, and so does the check screen.
    expect(screen.getByText('438 kcal')).toBeOnTheScreen();
    await press(/^Two buns/);
    expect(await screen.findByLabelText(/^292 kcal, estimated range/)).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: /^Bun, about 100 g · 146 kcal/ })).toHaveLength(2);
  });
});

describe('protein, carbs and fat', () => {
  const { light } = palettes;
  const WINDOW = Dimensions.get('window');
  afterEach(() => act(async () => Dimensions.set({ window: WINDOW, screen: Dimensions.get('screen') })));

  /** A day with that many grams of each. */
  const dayOf = (protein: number, carbs: number, fat: number) => [
    meal('x', { day: TODAY, items: [{ ...food('a', 'A', 500), per100g: { kcal: 500, protein, carbs, fat, fiber: 0 } }] }),
  ];
  /** The bars of the three numbers. All of them are decoration, which an iPhone and an Android phone are told in ways of their own. */
  const bars = () =>
    screen
      .getByLabelText(/^Protein /)
      .parent!.parent!.queryAll(({ props }) => props.accessibilityElementsHidden === true && props.importantForAccessibility === 'no-hide-descendants');
  /** What a bar is made of, from one end to the other. */
  const partsOf = (bar?: TestInstance) => bar!.queryAll(() => true).map(styleOf);
  const direction = (view: TestInstance) => styleOf(view).flexDirection ?? 'column';
  const setWindow = (width: number, fontScale: number) =>
    Dimensions.set({ window: { ...WINDOW, width, fontScale }, screen: Dimensions.get('screen') });

  it('without a target share one bar, split by grams, with a dot that ties each name to its part', async () => {
    await openApp(ADULT, '/', dayOf(46, 120, 18));
    const protein = await screen.findByLabelText('Protein 46 g');
    const carbs = screen.getByLabelText('Carbs 120 g');
    const fat = screen.getByLabelText('Fat 18 g');

    expect(bars()).toHaveLength(1);
    const [bar] = bars();
    expect(partsOf(bar).map(({ backgroundColor, flex }) => [backgroundColor, flex])).toEqual([
      [light.protein, 46],
      [light.carbs, 120],
      [light.fat, 18],
    ]);
    // The card shows between the parts, and only the two ends of the bar are round.
    expect(bar).toHaveStyle({ flexDirection: 'row', gap: 2, borderRadius: radius.full, overflow: 'hidden' });
    expect(styleOf(bar!).backgroundColor).toBeUndefined();
    for (const part of partsOf(bar)) expect(part.borderRadius).toBeUndefined();

    for (const [number, color] of [[protein, light.protein], [carbs, light.carbs], [fat, light.fat]] as const) {
      const dots = number.queryAll((view) => styleOf(view).backgroundColor !== undefined).map(styleOf);
      expect(dots).toEqual([{ width: 8, height: 8, borderRadius: radius.full, backgroundColor: color }]);
    }
  });

  it('leave out of the bar what reads 0 g, together with its gap', async () => {
    await openApp(ADULT, '/', dayOf(4, 0.4, 0));
    expect(await screen.findByLabelText('Carbs 0 g')).toBeOnTheScreen();
    expect(partsOf(bars()[0]).map(({ backgroundColor }) => backgroundColor)).toEqual([light.protein]);
  });

  it('have an empty track when there is nothing of any of them', async () => {
    await openApp(ADULT, '/', dayOf(0, 0, 0));
    expect(await screen.findByLabelText('Protein 0 g')).toBeOnTheScreen();
    expect(bars()).toHaveLength(1);
    expect(partsOf(bars()[0])).toEqual([]);
    expect(bars()[0]).toHaveStyle({ backgroundColor: light.sunken, borderRadius: radius.full });
  });

  it('let one gram among hundreds be seen in the bar', async () => {
    await openApp(ADULT, '/', dayOf(1, 400, 20));
    expect(await screen.findByLabelText('Protein 1 g')).toBeOnTheScreen();
    expect(partsOf(bars()[0])[0]).toMatchObject({ backgroundColor: light.protein, flex: 1, minWidth: 4 });
  });

  it.each([
    [320, 1, 'beside each other'],
    [360, 1.3, 'beside each other'],
    [320, 1.3, 'on a line each'],
    [411, 2, 'on a line each'],
  ])('stand on a phone %d wide with text at %d times its size %s, so that dot and name fit', async (width, fontScale, place) => {
    setWindow(width, fontScale);
    await openApp(ADULT, '/', dayOf(46, 120, 18));
    const protein = await screen.findByLabelText('Protein 46 g');
    // First that of the three, then that of the name and the number of one of them.
    expect([direction(protein.parent!), direction(protein)]).toEqual(place === 'on a line each' ? ['column', 'row'] : ['row', 'column']);
  });

  it('with a target have a bar each, which shows the way to it', async () => {
    await openApp({ ...ADULT, target: TARGET }, '/', dayOf(46, 120, 67));
    const numbers = [
      await screen.findByLabelText('Protein 46 g of 100 g'),
      screen.getByLabelText('Carbs 120 g of 250 g'),
      screen.getByLabelText('Fat 67 g of 67 g'),
    ];
    expect(bars()).toHaveLength(3);
    expect(bars().map((bar) => bar.parent)).toEqual(numbers);
    expect(bars().map((bar) => styleOf(bar).backgroundColor)).toEqual([light.sunken, light.sunken, light.sunken]);
    expect(bars().flatMap(partsOf).map(({ backgroundColor, width }) => [backgroundColor, width])).toEqual([
      [light.protein, '46%'],
      [light.carbs, '48%'],
      [light.fat, '100%'],
    ]);
    // A dot would say that the names belong to the parts of a bar.
    for (const number of numbers) expect(number.queryAll((view) => styleOf(view).width === 8)).toEqual([]);
  });

  // A target of 10,000 kcal comes with more than a thousand grams of carbs, and needs wider columns for them.
  const LARGE_TARGET = { ...TARGET, kcal: 10_000, protein: 500, carbs: 1249, fat: 333 };
  it.each([
    ['a usual target', 411.43, 1, 'beside each other', TARGET],
    ['a usual target', 411.43, 1.3, 'beside each other', TARGET],
    ['a usual target', 360, 1, 'beside each other', TARGET],
    ['a usual target', 360, 1.3, 'below each other', TARGET],
    ['a usual target', 411.43, 2, 'below each other', TARGET],
    ['a usual target', 320, 1, 'below each other', TARGET],
    ['the largest target', 411.43, 1, 'beside each other', LARGE_TARGET],
    ['the largest target', 360, 1, 'below each other', LARGE_TARGET],
    ['the largest target', 411.43, 1.3, 'below each other', LARGE_TARGET],
    // Cards stop growing on a tablet, and so do the columns in a card.
    ['the largest target', 1000, 2, 'below each other', LARGE_TARGET],
  ])('with %s stand on a screen %d wide with text at %d times its size %s, so that each number fits', async (_name, width, fontScale, place, target) => {
    setWindow(width, fontScale);
    await openApp({ ...ADULT, target }, '/', dayOf(46, 120, 18));
    const protein = await screen.findByLabelText(/^Protein 46 g of /);
    const name = screen.getByText('Protein');
    // First that of the three, then that of the name and the number of one of them.
    expect([direction(protein.parent!), direction(name.parent!)]).toEqual(place === 'below each other' ? ['column', 'row'] : ['row', 'column']);
    // In both the bar comes after the words and is as wide as the room they have.
    expect(direction(protein)).toBe('column');
  });

  it('with a target keep a number, its unit and its target on one line', async () => {
    await openApp({ ...ADULT, target: TARGET }, '/', dayOf(46, 1120, 18));
    const numbers = await screen.findByText(/^1.120 g \/ 250$/);
    // Only no-break spaces, or the end of a line could come between them.
    const text = (view: TestInstance): string => view.children.map((child) => (typeof child === 'string' ? child : text(child))).join('');
    expect(text(numbers)).toMatch(/^1.120\u00a0g\u00a0\/\u00a0250$/);
    // What is still too long for its column is drawn smaller.
    expect(numbers).toHaveProp('numberOfLines', 1);
    expect(numbers).toHaveProp('adjustsFontSizeToFit', true);
  });

  it('with a target have bars that say what the numbers above them do: nothing at 0 g, and something from 1 g on', async () => {
    await openApp({ ...ADULT, target: TARGET }, '/', dayOf(1.2, 0.4, 0));
    expect(await screen.findByLabelText('Protein 1 g of 100 g')).toBeOnTheScreen();
    expect(screen.getByLabelText('Carbs 0 g of 250 g')).toBeOnTheScreen();
    const [protein, carbs, fat] = bars().map((bar) => partsOf(bar)[0]);
    expect(protein).toMatchObject({ width: '1%', minWidth: 6 });
    for (const nothing of [carbs, fat]) {
      expect(nothing).toMatchObject({ width: '0%' });
      expect(nothing).not.toHaveProperty('minWidth');
    }
  });
});

describe('a meal in the diary', () => {
  /** The icons in a view, by the names an iPhone has for them. */
  const iconsIn = (view: TestInstance) => view.queryAll(({ props }) => typeof props.name === 'string').map(({ props }) => props.name);

  it('without a picture has the same fork and knife in front, however it was logged', async () => {
    const origins = mealOriginSchema.options;
    await openApp(ADULT, '/', origins.map((origin) => meal(origin, { day: TODAY, origin })));
    for (const origin of origins) {
      const row = await screen.findByRole('button', { name: new RegExp(`^Meal ${origin}, `) });
      expect([origin, iconsIn(row)]).toEqual([origin, ['fork.knife', 'chevron.right']]);
    }
  });

  it('with a picture has that in front instead', async () => {
    const { media } = await openApp(ADULT, '/', [meal('p', { day: TODAY, photo: 'p.jpg' })]);
    const row = await screen.findByRole('button', { name: /^Meal p, / });
    expect(iconsIn(row)).toEqual(['chevron.right']);
    expect(media.photoUri).toHaveBeenCalledWith('p.jpg');
  });
});
