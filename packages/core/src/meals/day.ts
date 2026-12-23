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
