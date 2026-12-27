import { daysEnding } from '../meals/day';
import { mealsTotal, type Day, type Meal } from '../meals/meal';
import type { Nutrients } from '../nutrition/nutrients';

export interface DayTotal {
  day: Day;
  /** `undefined` when nothing was logged: a gap is missing data, not a day of 0 kcal. */
  total: Nutrients | undefined;
}

export interface Trend {
  days: DayTotal[];
  /** How many of the days have entries, today included: this is about using the diary. */
  loggedDays: number;
  /** How many of the days are over: all but today. */
  fullDays: number;
  /** How many of the full days have entries. The average is made of them. */
  averagedDays: number;
  /** `undefined` until a full day has entries. */
  average: Nutrients | undefined;
}

/**
 * The `length` days up to `end`, which is taken for today. That day is on the list but not in the average: it is not over
 * yet, so the average would read too low all day.
 */
export function buildTrend(meals: readonly Meal[], end: Day, length: number): Trend {
  const mealsByDay = new Map<Day, Meal[]>();
  for (const meal of meals) mealsByDay.set(meal.day, [...(mealsByDay.get(meal.day) ?? []), meal]);
  const days = daysEnding(end, length).map((day) => {
    const logged = mealsByDay.get(day);
    return { day, total: logged ? mealsTotal(logged) : undefined };
  });
  const full = days.slice(0, -1);
  const averaged = totalsOf(full);
  return {
    days,
    loggedDays: totalsOf(days).length,
    fullDays: full.length,
    averagedDays: averaged.length,
    average: averageOf(averaged),
  };
}

/** Of the days with entries. The others have no total. */
function totalsOf(days: readonly DayTotal[]): Nutrients[] {
  return days.flatMap(({ total }) => (total ? [total] : []));
}

function averageOf(totals: readonly Nutrients[]): Nutrients | undefined {
  if (totals.length === 0) return undefined;
  const mean = (key: keyof Nutrients) => totals.reduce((sum, total) => sum + total[key], 0) / totals.length;
  return { kcal: mean('kcal'), protein: mean('protein'), carbs: mean('carbs'), fat: mean('fat'), fiber: mean('fiber') };
}
