import type { Day } from './meal';

/** Formats with local date parts: `toISOString` would shift the day near midnight. */
export function toDay(date: Date): Day {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Local noon, so adding days never crosses a daylight-saving gap into the wrong date. */
export function dayToDate(day: Day): Date {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return new Date(year, month - 1, date, 12);
}

export function addDays(day: Day, count: number): Day {
  const date = dayToDate(day);
  date.setDate(date.getDate() + count);
  return toDay(date);
}

/** The `count` days ending on `end`, oldest first. */
export function daysEnding(end: Day, count: number): Day[] {
  return Array.from({ length: count }, (_, index) => addDays(end, index - count + 1));
}

const DAY_MS = 86_400_000;

/** Whole days from `from` to `to`; negative when `to` is the earlier one. */
export function daysBetween(from: Day, to: Day): number {
  return Math.round((dayToDate(to).getTime() - dayToDate(from).getTime()) / DAY_MS);
}

/**
 * The last day of the page that holds `day`, when the past is cut into pages of `length` days
 * counted back from `today`. A day picker that shows one page stays put while a day on it is chosen.
 */
export function pageEnding(day: Day, today: Day, length: number): Day {
  const back = Math.max(0, daysBetween(day, today));
  return addDays(today, -Math.floor(back / length) * length);
}
