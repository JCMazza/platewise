import {
  addDays,
  isExact,
  plainDigits,
  readableName,
  toDay,
  writeDay,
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
  return writeDay(day, { weekday: 'short', day: 'numeric', month: 'short' });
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
/** One such group that does not end in 0. It may as well be three decimals: 70.125 g from a kitchen scale. */
const UNCLEAR = /^[1-9]\d{0,2}[.,]\d{2}[1-9]$/;

/** The digits as 0 to 9, and the Arabic decimal sign as a point. Every character keeps its place. */
const plainAmount = (text: string) => plainDigits(text.trim()).replace(ARABIC_DECIMAL_SIGN, '.');

/**
 * Accepts a decimal comma and separators of thousands. “1,200” and “1.200” are both 1200, whichever sign the phone uses for
 * decimals: nobody ends a decimal number with a 0. “1,234” could be either, and the two are a thousand times apart. So it is
 * undefined, like anything that is not a non-negative number, and its field has to ask: see `amountProblem`.
 */
export function parseAmount(text: string): number | undefined {
  const plain = plainAmount(text);
  if (UNCLEAR.test(plain)) return undefined;
  const normalized = THOUSANDS.test(plain) ? plain.replace(/[.,]/g, '') : plain.replace(',', '.');
  if (!/^\d*\.?\d+$/.test(normalized) && !/^\d+\.$/.test(normalized)) return undefined;
  return Number.parseFloat(normalized);
}

/**
 * The two numbers that a text like “1,234” can stand for, each written so that only one way is left to read it: “1234” and
 * “1,23”. Three decimals would leave both open again. The digits and the sign are the ones that the keyboard of this phone has.
 */
export function readingsOf(text: string): { thousands: string; decimal: string } | undefined {
  const typed = text.trim();
  const plain = plainAmount(typed);
  if (!UNCLEAR.test(plain)) return undefined;
  const sign = typed.charAt(plain.search(/[.,]/));
  // The digits of every script follow each other from its zero on.
  const zero = typed.charCodeAt(0) - Number(plain.charAt(0));
  const asTyped = (value: number) =>
    String(value)
      .replace('.', sign)
      .replace(/\d/g, (digit) => String.fromCharCode(zero + Number(digit)));
  const thousands = Number(plain.replace(/[.,]/, ''));
  // Rounded as a whole number, because a decimal one like 1.005 is a little less than that in a computer.
  return { thousands: asTyped(thousands), decimal: asTyped(Math.round(thousands / 10) / 100) };
}

/**
 * What a field says about a text that `parseAmount` cannot use. An empty field is not wrong, and while somebody `isTyping`
 * neither is a sign alone, which may become “.5”.
 */
export function amountProblem(text: string, { isTyping = false } = {}): string | undefined {
  const plain = plainAmount(text);
  if (plain === '' || parseAmount(text) !== undefined || (isTyping && /^[.,]$/.test(plain))) return undefined;
  const readings = readingsOf(text);
  return readings ? `Enter ${readings.thousands} or ${readings.decimal}` : 'Please enter a number';
}
