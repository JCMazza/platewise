import { itemNutrients } from '@platewise/core';
import type { DiaryMeal } from '@/data/meal-repository';

const HEADER = ['date', 'meal', 'title', 'food', 'grams', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'source'];

export function toCsv(meals: readonly DiaryMeal[]): string {
  const rows = meals.flatMap((meal) =>
    meal.items.map((item) => {
      const { kcal, protein, carbs, fat, fiber } = itemNutrients(item);
      const grams = item.weightUnknown ? '' : item.grams.likely.toFixed(1);
      const macros = [protein, carbs, fat, fiber].map((value) => value.toFixed(1));
      // Whole kcal, as the diary counts them. The rows of a day then come to the total that the app shows for it.
      return [meal.day, meal.slot, meal.title, item.name, grams, String(Math.round(kcal)), ...macros, item.source.kind];
    }),
  );
  return [HEADER, ...rows].map((row) => row.map(escapeCell).join(',')).join('\r\n');
}

function escapeCell(value: string): string {
  // A leading =, +, - or @ would run as a formula when the file is opened in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
