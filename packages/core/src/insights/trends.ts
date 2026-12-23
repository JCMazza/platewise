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
  loggedDays: number;
  average: Nutrients | undefined;
}

export function buildTrend(meals: readonly Meal[], end: Day, length: number): Trend {
  const mealsByDay = new Map<Day, Meal[]>();
  for (const meal of meals) mealsByDay.set(meal.day, [...(mealsByDay.get(meal.day) ?? []), meal]);
  const days = daysEnding(end, length).map((day) => {
    const logged = mealsByDay.get(day);
    return { day, total: logged ? mealsTotal(logged) : undefined };
  });
  const totals = days.flatMap(({ total }) => (total ? [total] : []));
  return { days, loggedDays: totals.length, average: averageOf(totals) };
}

function averageOf(totals: readonly Nutrients[]): Nutrients | undefined {
  if (totals.length === 0) return undefined;
  const mean = (key: keyof Nutrients) => totals.reduce((sum, total) => sum + total[key], 0) / totals.length;
  return { kcal: mean('kcal'), protein: mean('protein'), carbs: mean('carbs'), fat: mean('fat'), fiber: mean('fiber') };
}
