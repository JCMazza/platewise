import { describe, expect, it } from 'vitest';
import type { Meal } from '../meals/meal';
import { buildTrend } from './trends';

const meal = (day: string, kcal: number): Meal => ({
  id: `${day}-${kcal}`,
  day,
  slot: 'lunch',
  title: 'Meal',
  origin: 'manual',
  createdAt: '2026-12-01T12:00:00.000Z',
  items: [
    {
      id: 'i',
      name: 'Food',
      grams: { low: 100, likely: 100, high: 100 },
      per100g: { kcal, protein: 0, carbs: 0, fat: 0, fiber: 0 },
      source: { kind: 'custom' },
      confidence: 'high',
      portions: [],
    },
  ],
});

describe('buildTrend', () => {
  it('averages only days with entries, so gaps do not look like fasting', () => {
    const trend = buildTrend([meal('2026-12-01', 600), meal('2026-12-01', 900), meal('2026-12-03', 2500)], '2026-12-04', 7);
    expect(trend.days).toHaveLength(7);
    expect(trend.loggedDays).toBe(2);
    expect(trend.average?.kcal).toBe(2000);
    expect(trend.days.at(-3)).toEqual({ day: '2026-12-02', total: undefined });
  });

  it.each([7, 30])('keeps today in the list of %i days and out of the average, because it is not over', (length) => {
    const trend = buildTrend([meal('2026-12-01', 1500), meal('2026-12-02', 2500), meal('2026-12-03', 200)], '2026-12-03', length);
    expect(trend.average?.kcal).toBe(2000);
    expect(trend.days).toHaveLength(length);
    expect(trend.days.at(-1)).toMatchObject({ day: '2026-12-03', total: { kcal: 200 } });
    // Two of the full days went into the average. The diary was used on three.
    expect(trend).toMatchObject({ averagedDays: 2, fullDays: length - 1, loggedDays: 3 });
  });

  it.each([7, 30])('has no average of %i days while only today has entries, and has one the day after', (length) => {
    const meals = [meal('2026-12-03', 600)];
    expect(buildTrend(meals, '2026-12-03', length)).toMatchObject({ average: undefined, averagedDays: 0, loggedDays: 1 });
    expect(buildTrend(meals, '2026-12-04', length)).toMatchObject({ average: { kcal: 600 }, averagedDays: 1, loggedDays: 1 });
  });

  it('has no average without entries', () => {
    expect(buildTrend([], '2026-12-03', 7).average).toBeUndefined();
  });
});
