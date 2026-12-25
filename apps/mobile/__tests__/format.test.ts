import { exactly, type Day } from '@platewise/core';
import {
  describeAmount,
  describeSource,
  formatCount,
  formatDay,
  formatGrams,
  formatKcal,
  formatKcalRange,
  formatNumber,
  parseAmount,
} from '@/ui/format';

// The everyday cases of parseAmount, formatKcalRange and describeAmount are in services.test.ts.
// This file has the edges, and the functions that had no test yet.

/** Numbers and dates are written the way the phone is set up, and so are the expectations. */
const written = (value: number) => value.toLocaleString();
/** The space that no line ends at. Between a number and its unit it keeps the two together. */
const NO_BREAK = '\u00a0';

describe('formatNumber', () => {
  it.each([
    [0, 0],
    [0.4, 0],
    [0.5, 1],
    [149.6, 150],
  ])('writes %d as the whole number %d', (value, whole) => {
    expect(formatNumber(value)).toBe(written(whole));
  });

  it('groups thousands the way the phone does, also in front of the unit', () => {
    expect(formatNumber(1839.6)).toBe(written(1840));
    expect(formatKcal(1839.6)).toBe(`${written(1840)}${NO_BREAK}kcal`);
    expect(formatGrams(1839.6)).toBe(`${written(1840)}${NO_BREAK}g`);
  });
});

describe('formatCount', () => {
  it.each([
    [0, 'meals'],
    [1, 'meal'],
    [1.5, 'meals'],
    [2, 'meals'],
    [1200, 'meals'],
  ])('says how many there are: %d %s', (count, word) => {
    expect(formatCount(count, 'meal')).toBe(`${written(count)}${NO_BREAK}${word}`);
  });
});

it('keeps every number and its unit on one line', () => {
  const estimate = { low: 570, likely: 665, high: 780 };
  const texts = [
    formatKcal(665),
    formatGrams(85),
    formatKcalRange(estimate) ?? '',
    describeAmount({ grams: estimate }),
    describeAmount({ grams: exactly(150), weightUnknown: true }),
    formatCount(3, 'item'),
  ];
  for (const text of texts) {
    expect(text).toMatch(/\d\u00a0[a-z]+$/);
    expect(text).not.toMatch(/\d [a-z]/);
  }
});

describe('formatKcalRange', () => {
  it.each([
    [{ low: 96, likely: 100, high: 104 }],
    [{ low: 195, likely: 198, high: 204 }],
    [{ low: 0, likely: 2, high: 4 }],
  ])('hides %j, whose bounds round to the same ten', (estimate) => {
    expect(formatKcalRange(estimate)).toBeUndefined();
  });

  it.each([
    [{ low: 94, likely: 100, high: 105 }, 90, 110],
    [{ low: 0, likely: 3, high: 5 }, 0, 10],
    [{ low: 1244, likely: 1400, high: 1556 }, 1240, 1560],
  ])('rounds the bounds of %j to %d and %d', (estimate, low, high) => {
    expect(formatKcalRange(estimate)).toBe(`${written(low)}–${written(high)}${NO_BREAK}kcal`);
  });
});

describe('formatDay', () => {
  const today: Day = '2026-12-24';
  const shortDate = (year: number, month: number, date: number) =>
    new Date(year, month - 1, date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('calls the current day Today and the one before it Yesterday', () => {
    expect(formatDay(today, today)).toBe('Today');
    expect(formatDay('2026-12-23', today)).toBe('Yesterday');
  });

  // Ends of months and years, a leap day, and the nights the clocks change in Europe and in North America.
  it.each([
    ['2026-12-31', '2027-01-01'],
    ['2026-02-28', '2026-03-01'],
    ['2028-02-29', '2028-03-01'],
    ['2026-03-28', '2026-03-29'],
    ['2026-10-24', '2026-10-25'],
    ['2026-03-07', '2026-03-08'],
    ['2026-10-31', '2026-11-01'],
  ])('knows that %s is the day before %s', (day, dayAfter) => {
    expect(formatDay(day, dayAfter)).toBe('Yesterday');
    expect(formatDay(dayAfter, dayAfter)).toBe('Today');
  });

  it('writes any other day as a short date without the year', () => {
    expect(formatDay('2026-12-20', today)).toBe(shortDate(2026, 12, 20));
    expect(formatDay('2025-12-24', today)).toBe(shortDate(2025, 12, 24));
    expect(formatDay('2026-12-20', today)).not.toContain(written(2026));
  });

  it('has no word of its own for tomorrow', () => {
    expect(formatDay('2026-12-25', today)).toBe(shortDate(2026, 12, 25));
  });

  // Just after and just before midnight: the day must come from the local date, whatever the time zone.
  it.each([
    [0, 20],
    [23, 40],
  ])('takes today from the clock at %d:%d when it is not given', (hours, minutes) => {
    jest.useFakeTimers({ now: new Date(2026, 5, 15, hours, minutes) });
    expect(formatDay('2026-06-15')).toBe('Today');
    expect(formatDay('2026-06-14')).toBe('Yesterday');
  });
});

describe('describeAmount', () => {
  it('says "about" in front of a weight that is an estimate', () => {
    expect(describeAmount({ grams: { low: 120, likely: 149.6, high: 190 } })).toBe(`about 150${NO_BREAK}g`);
  });

  it.each([
    [0, 0],
    [50, 0.5],
    [150, 1.5],
    [200, 2],
  ])('counts %d g of a food of unknown weight as %d portions', (grams, portions) => {
    expect(describeAmount({ grams: exactly(grams), weightUnknown: true })).toBe(`${written(portions)}${NO_BREAK}portions`);
  });
});

describe('describeSource', () => {
  it('names the USDA entry a number came from', () => {
    expect(describeSource({ kind: 'usda', fdcId: 173944, name: 'Bananas, raw' })).toBe('USDA: Bananas, raw');
  });

  // USDA has words of its own for a detail that was not recorded. Under a food in a meal they only puzzle.
  it.each([
    ['Rice, cooked, NFS', 'Rice, cooked'],
    ['Chicken, NS as to part, baked, broiled, or roasted, skin eaten', 'Chicken, baked, broiled, or roasted, skin eaten'],
    ['Rice, white, cooked, NS as to fat', 'Rice, white, cooked'],
    ['Broccoli, cooked, as ingredient', 'Broccoli, cooked'],
  ])('names the USDA entry "%s" without its database jargon', (name, readable) => {
    expect(describeSource({ kind: 'usda', fdcId: 173944, name })).toBe(`USDA: ${readable}`);
  });

  it('credits Open Food Facts and its licence, which the licence asks for', () => {
    const credit = describeSource({ kind: 'open-food-facts', barcode: '3017620422003', name: 'Hazelnut spread' });
    expect(credit).toContain('Open Food Facts');
    expect(credit).toContain('ODbL');
  });

  it('does not pass an AI estimate off as a looked-up value', () => {
    expect(describeSource({ kind: 'model-estimate' })).toMatch(/^AI estimate/);
  });

  it('says something different for every kind of source', () => {
    const descriptions = [
      describeSource({ kind: 'usda', fdcId: 173944, name: 'Bananas, raw' }),
      describeSource({ kind: 'open-food-facts', barcode: '3017620422003', name: 'Hazelnut spread' }),
      describeSource({ kind: 'label' }),
      describeSource({ kind: 'model-estimate' }),
      describeSource({ kind: 'custom' }),
    ];
    expect(new Set(descriptions).size).toBe(descriptions.length);
    expect(descriptions.every((description) => description.trim().length > 0)).toBe(true);
  });
});

describe('parseAmount', () => {
  it.each([
    [',5', 0.5],
    ['0', 0],
    ['007', 7],
    ['\t3,25\n', 3.25],
    ['1,20', 1.2],
    ['0,125', 0.125],
    ['1234.567', 1234.567],
    // Three digits behind either sign are a group of thousands. The app writes such numbers itself, and nobody means a thousandth of a gram.
    ['1,200', 1200],
    ['1.200', 1200],
    ['12,500', 12_500],
    ['1,234,567', 1_234_567],
  ])('reads %j as %d', (text, value) => {
    expect(parseAmount(text)).toBe(value);
  });

  it.each([
    ['Arabic', 0x660],
    ['Persian', 0x6f0],
    ['Devanagari', 0x966],
    ['Bengali', 0x9e6],
    ['Thai', 0xe50],
    ['wide', 0xff10],
  ])('reads a number typed in %s digits', (_, zero) => {
    const typed = (text: string) => text.replace(/\d/g, (digit) => String.fromCharCode(zero + Number(digit)));
    expect(parseAmount(typed('9876543210'))).toBe(9_876_543_210);
    expect(parseAmount(typed('1,200'))).toBe(1200);
    expect(parseAmount(typed('2.5'))).toBe(2.5);
  });

  it('knows the decimal sign that comes with Arabic digits', () => {
    expect(parseAmount('\u0662\u066b\u0665')).toBe(2.5);
  });

  it.each(['.', ',', '1e3', '+5', '1 000', '1,234.5', '1.234,5', '1.234,567', '1,2,3', 'Infinity', 'NaN', '0x10', '1/2'])('does not take %j for a number', (text) => {
    expect(parseAmount(text)).toBeUndefined();
  });
});
