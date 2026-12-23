import { addDays, dayToDate, isExact, toDay, type Day, type Estimate, type FoodItem, type NutritionSource } from '@platewise/core';

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString();
}

export function formatKcal(value: number): string {
  return `${formatNumber(value)} kcal`;
}

/** Bounds are rounded to 10 kcal: finer steps would suggest a precision an estimate lacks. */
export function formatKcalRange(estimate: Estimate): string | undefined {
  if (isExact(estimate)) return undefined;
  const low = Math.round(estimate.low / 10) * 10;
  const high = Math.round(estimate.high / 10) * 10;
  return low === high ? undefined : `${formatNumber(low)}–${formatNumber(high)} kcal`;
}

export function formatDay(day: Day, today = toDay(new Date())): string {
  if (day === today) return 'Today';
  if (day === addDays(today, -1)) return 'Yesterday';
  return dayToDate(day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "about 150 g", or a number of portions when nobody knows the weight. */
export function describeAmount({ grams, weightUnknown }: Pick<FoodItem, 'grams' | 'weightUnknown'>): string {
  if (!weightUnknown) return `${isExact(grams) ? '' : 'about '}${formatNumber(grams.likely)} g`;
  const count = Math.round(grams.likely) / 100;
  return `${count.toLocaleString()} ${count === 1 ? 'portion' : 'portions'}`;
}

export function describeSource(source: NutritionSource): string {
  switch (source.kind) {
    case 'usda':
      return `USDA: ${source.name}`;
    case 'open-food-facts':
      return 'Open Food Facts community data (ODbL)';
    case 'label':
      return 'Stated on the label or menu, or by you';
    case 'model-estimate':
      return 'AI estimate, no database match';
    case 'custom':
      return 'Entered by you';
  }
}

/** Accepts a decimal comma. Returns undefined for anything that is not a non-negative number. */
export function parseAmount(text: string): number | undefined {
  const normalized = text.trim().replace(',', '.');
  if (!/^\d*\.?\d+$/.test(normalized) && !/^\d+\.$/.test(normalized)) return undefined;
  return Number.parseFloat(normalized);
}
