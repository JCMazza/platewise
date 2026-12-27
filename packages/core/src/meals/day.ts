import type { Day } from './meal';

/**
 * What the clock on the wall shows at a moment, where the phone is now.
 *
 * `getHours` and its like would not do. The JavaScript engine of the app reads the time zone once, when it starts, and after a
 * flight goes on with the old one for as long as the app stays in memory. `Intl` asks the phone every time.
 */
function onTheClock(date: Date): (part: 'year' | 'month' | 'day' | 'hour') => string {
  const parts = new Intl.DateTimeFormat('en-US', {
    calendar: 'gregory',
    numberingSystem: 'latn',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
  }).formatToParts(date);
  return (part) => parts.find(({ type }) => type === part)?.value ?? '';
}

/** The day it is at a moment, where the phone is now. */
export function toDay(date: Date): Day {
  const read = onTheClock(date);
  return `${read('year')}-${read('month')}-${read('day')}`;
}

/** The hour of the day it is at a moment, from 0 to 23, where the phone is now. */
export function hourOf(date: Date): number {
  return Number(onTheClock(date)('hour'));
}

/** A day is a date on the calendar and no moment. Counted in UTC, neither a time zone nor a clock change can shift it. */
function startOf(day: Day): Date {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date));
}

/** A day in the words of the phone, for example "Thu, Dec 24". */
export function writeDay(day: Day, parts: Intl.DateTimeFormatOptions): string {
  return startOf(day).toLocaleDateString(undefined, { ...parts, timeZone: 'UTC' });
}

export function addDays(day: Day, count: number): Day {
  const date = startOf(day);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** The `count` days ending on `end`, oldest first. */
export function daysEnding(end: Day, count: number): Day[] {
  return Array.from({ length: count }, (_, index) => addDays(end, index - count + 1));
}

const DAY_MS = 86_400_000;

/** Whole days from `from` to `to`; negative when `to` is the earlier one. */
export function daysBetween(from: Day, to: Day): number {
  return (startOf(to).getTime() - startOf(from).getTime()) / DAY_MS;
}

/**
 * The last day of the page that holds `day`, when the past is cut into pages of `length` days
 * counted back from `today`. A day picker that shows one page stays put while a day on it is chosen.
 */
export function pageEnding(day: Day, today: Day, length: number): Day {
  const back = Math.max(0, daysBetween(day, today));
  return addDays(today, -Math.floor(back / length) * length);
}
