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
    const trend = buildTrend([meal('2026-12-01', 600), meal('2026-12-01', 900), meal('2026-12-03', 2500)], '2026-12-03', 7);
    expect(trend.days).toHaveLength(7);
    expect(trend.loggedDays).toBe(2);
    expect(trend.average?.kcal).toBe(2000);
    expect(trend.days.at(-2)).toEqual({ day: '2026-12-02', total: undefined });
  });

  it('has no average without entries', () => {
    expect(buildTrend([], '2026-12-03', 7).average).toBeUndefined();
  });
});
