import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDays, daysBetween, daysEnding, hourOf, pageEnding, toDay, writeDay } from './day';
import { exactly } from '../nutrition/estimate';
import { itemKcal, itemNutrients, scaleItem, totalNutrients, withGrams, withKnownWeight, withUnknownWeight, type FoodItem } from './food-item';
import { describeItems, mealsTotal, slotForHour, type Meal } from './meal';

const item: FoodItem = {
  id: '1',
  name: 'Rice',
  grams: { low: 100, likely: 200, high: 300 },
  per100g: { kcal: 130, protein: 3, carbs: 28, fat: 0, fiber: 0 },
  source: { kind: 'custom' },
  confidence: 'medium',
  portions: [],
};

describe('food items', () => {
  it('derives a calorie range from the weight range', () => {
    expect(itemKcal(item)).toEqual({ low: 130, likely: 260, high: 390 });
  });

  it('drops the uncertainty once the user states a weight', () => {
    expect(withGrams(item, 150).grams).toEqual({ low: 150, likely: 150, high: 150 });
  });

  it('keeps relative uncertainty when scaling, and never goes below zero', () => {
    expect(scaleItem(item, 0.5).grams).toEqual({ low: 50, likely: 100, high: 150 });
    expect(scaleItem(item, -1).grams.high).toBe(0);
  });
});

describe('the total of a meal and of a day', () => {
  /** 145.5 kcal, which a list shows as 146. */
  const bun: FoodItem = { ...item, name: 'Bun', grams: exactly(50), per100g: { kcal: 291, protein: 9.3, carbs: 50, fat: 5, fiber: 2 } };
  const meal: Meal = { id: 'm', day: '2026-12-24', slot: 'snack', title: 'Buns', origin: 'search', items: [bun, bun], createdAt: '2026-12-24T15:00:00.000Z' };

  it('is what the foods come to that are listed below it', () => {
    expect(totalNutrients([bun]).kcal).toBe(146);
    expect(totalNutrients(meal.items).kcal).toBe(292);
    expect(mealsTotal([meal, meal]).kcal).toBe(584);
  });

  it('loses nothing of the macros, which are not listed for each food', () => {
    expect(totalNutrients(meal.items)).toEqual({ kcal: 292, protein: 9.3, carbs: 50, fat: 5, fiber: 2 });
  });

  it('is nothing without foods', () => {
    expect(totalNutrients([])).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 });
  });
});

describe('a food entered without its weight', () => {
  /** Half a portion of something with 412 kcal. */
  const pie: FoodItem = { ...item, name: 'Pie', grams: exactly(50), per100g: { kcal: 412, protein: 6, carbs: 50, fat: 21, fiber: 2 }, weightUnknown: true };

  it('adds up to the same with every weight on the way to the right one', () => {
    let weighed = pie;
    for (const grams of [1, 18, 180]) {
      weighed = withKnownWeight(weighed, grams);
      expect(weighed.grams).toEqual(exactly(grams));
      expect(weighed).not.toHaveProperty('weightUnknown');
      expect(itemNutrients(weighed).kcal).toBeCloseTo(206, 9);
      expect(itemNutrients(weighed).fat).toBeCloseTo(10.5, 9);
    }
  });

  it('counts as one portion again when the weight is taken back', () => {
    const portion = withUnknownWeight(withKnownWeight(pie, 18));
    expect(portion).toMatchObject({ weightUnknown: true, grams: exactly(100) });
    expect(itemNutrients(portion).kcal).toBeCloseTo(206, 9);
  });
});

/**
 * The phone is somewhere else than when the app was started. The JavaScript engine of the app goes on with the time zone of
 * the start in `getHours` and its like, as Node does here, while `Intl` and the texts of a date have the new one.
 */
function flyTo(timeZone: string) {
  const { DateTimeFormat } = Intl;
  vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (locales, options) {
    return new DateTimeFormat(locales, { timeZone, ...options });
  });
  vi.spyOn(Date.prototype, 'toLocaleDateString').mockImplementation(function (this: Date, locales?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
    return new DateTimeFormat(locales, { timeZone, ...options }).format(this);
  });
}

describe('after a flight, with the app still open', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const NOW = new Date('2026-12-27T12:15:00Z');

  it.each([
    ['Asia/Tokyo', '2026-12-27', 21],
    ['America/Los_Angeles', '2026-12-27', 4],
    ['Pacific/Kiritimati', '2026-12-28', 2],
    ['Pacific/Pago_Pago', '2026-12-27', 1],
    ['Pacific/Auckland', '2026-12-28', 1],
  ])('takes the day and the hour from the clocks in %s', (timeZone, day, hour) => {
    flyTo(timeZone);
    expect(toDay(NOW)).toBe(day);
    expect(hourOf(NOW)).toBe(hour);
  });

  it('calls the first hour of a day 0', () => {
    flyTo('Asia/Tokyo');
    expect(hourOf(new Date('2026-12-27T15:30:00Z'))).toBe(0);
    expect(toDay(new Date('2026-12-27T15:30:00Z'))).toBe('2026-12-28');
  });

  it.each(['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Kolkata'])('writes and counts days the same in %s as anywhere else', (timeZone) => {
    flyTo(timeZone);
    expect(writeDay('2026-12-27', { day: 'numeric' })).toBe('27');
    expect(addDays('2026-12-27', 1)).toBe('2026-12-28');
    expect(daysBetween('2026-12-27', '2027-01-03')).toBe(7);
  });
});

describe('days', () => {
  it('uses the local calendar date late in the evening', () => {
    expect(toDay(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });

  it('crosses months, years and daylight-saving changes', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
    expect(daysEnding('2026-03-01', 3)).toEqual(['2026-02-27', '2026-02-28', '2026-03-01']);
  });

  it('counts whole days, also across a clock change and a year', () => {
    expect(daysBetween('2026-12-24', '2026-12-24')).toBe(0);
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysBetween('2026-12-24', '2026-12-20')).toBe(-4);
  });

  it('keeps a week of days on one page until the page is left', () => {
    const today = '2026-12-24';
    expect(pageEnding(today, today, 7)).toBe(today);
    expect(pageEnding('2026-12-18', today, 7)).toBe(today);
    expect(pageEnding('2026-12-17', today, 7)).toBe('2026-12-17');
    expect(pageEnding('2026-12-11', today, 7)).toBe('2026-12-17');
    expect(pageEnding('2026-12-10', today, 7)).toBe('2026-12-10');
  });

  it('never pages into the future', () => {
    expect(pageEnding('2026-12-25', '2026-12-24', 7)).toBe('2026-12-24');
  });
});

describe('meal labels', () => {
  it.each([[7, 'breakfast'], [12, 'lunch'], [16, 'snack'], [19, 'dinner'], [23, 'snack']] as const)(
    'suggests a slot at %i:00',
    (hour, slot) => {
      expect(slotForHour(hour)).toBe(slot);
    },
  );

  it('summarises items', () => {
    expect(describeItems(['Rice'])).toBe('Rice');
    expect(describeItems(['Rice', 'Dal'])).toBe('Rice and Dal');
    expect(describeItems(['Rice', 'Dal', 'Naan', 'Raita'])).toBe('Rice, Dal + 2 more');
  });
});
