import {
  addDays,
  dayToDate,
  isExact,
  plainDigits,
  readableName,
  toDay,
  type Day,
  type Estimate,
  type FoodItem,
  type NutritionSource,
} from '@platewise/core';

/**
 * Stands between a number and its unit in everything below. No line ends at it, so “85 g” is never torn apart, and a
 * screen reader takes it for the space it looks like. It is for texts on the screen only: a file, the database and the
 * server get ordinary spaces.
 */
const NO_BREAK_SPACE = '\u00a0';

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString();
}

export function formatKcal(value: number): string {
  return `${formatNumber(value)}${NO_BREAK_SPACE}kcal`;
}

export function formatGrams(value: number): string {
  return `${formatNumber(value)}${NO_BREAK_SPACE}g`;
}

/** “1 meal”, “2 meals”. For words that take an s when there is more than one. */
export function formatCount(count: number, noun: string): string {
  return `${count.toLocaleString()}${NO_BREAK_SPACE}${noun}${count === 1 ? '' : 's'}`;
}

/** Bounds are rounded to 10 kcal: finer steps would suggest a precision an estimate lacks. */
export function formatKcalRange(estimate: Estimate): string | undefined {
  if (isExact(estimate)) return undefined;
  const low = Math.round(estimate.low / 10) * 10;
  const high = Math.round(estimate.high / 10) * 10;
  return low === high ? undefined : `${formatNumber(low)}–${formatKcal(high)}`;
}

export function formatDay(day: Day, today = toDay(new Date())): string {
  if (day === today) return 'Today';
  if (day === addDays(today, -1)) return 'Yesterday';
  return dayToDate(day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "about 150 g", or a number of portions when nobody knows the weight. */
export function describeAmount({ grams, weightUnknown }: Pick<FoodItem, 'grams' | 'weightUnknown'>): string {
  if (!weightUnknown) return `${isExact(grams) ? '' : 'about '}${formatGrams(grams.likely)}`;
  return formatCount(Math.round(grams.likely) / 100, 'portion');
}

export function describeSource(source: NutritionSource): string {
  switch (source.kind) {
    case 'usda':
      return `USDA: ${readableName(source.name)}`;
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

const ARABIC_DECIMAL_SIGN = '\u066b';
/** The same sign in front of every group of three digits, the way the app writes 1,200 itself. */
const THOUSANDS = /^[1-9]\d{0,2}([.,])\d{3}(?:\1\d{3})*$/;

/**
 * Accepts a decimal comma and separators of thousands. “1,200” and “1.200” are both 1200, whichever sign the phone uses for
 * decimals: nobody means a thousandth of a gram. Returns undefined for anything that is not a non-negative number.
 */
export function parseAmount(text: string): number | undefined {
  const plain = plainDigits(text.trim()).replace(ARABIC_DECIMAL_SIGN, '.');
  const normalized = THOUSANDS.test(plain) ? plain.replace(/[.,]/g, '') : plain.replace(',', '.');
  if (!/^\d*\.?\d+$/.test(normalized) && !/^\d+\.$/.test(normalized)) return undefined;
  return Number.parseFloat(normalized);
}
