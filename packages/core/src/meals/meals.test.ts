import { describe, expect, it } from 'vitest';
import { addDays, daysEnding, toDay } from './day';
import { itemKcal, scaleItem, withGrams, type FoodItem } from './food-item';
import { describeItems, slotForHour } from './meal';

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

describe('days', () => {
  it('uses the local calendar date late in the evening', () => {
    expect(toDay(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });

  it('crosses months, years and daylight-saving changes', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
    expect(daysEnding('2026-03-01', 3)).toEqual(['2026-02-27', '2026-02-28', '2026-03-01']);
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
