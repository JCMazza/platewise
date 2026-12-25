import { addDays, dayToDate, toDay, type Day } from '@platewise/core';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { renewBlank } from '@/features/draft/draft-store';
import { useServices } from '@/services/app-services';
import { formatDay } from '@/ui/format';
import { useToday } from './use-today';

interface DiaryDay {
  /** `undefined` follows the calendar, so the diary moves on at midnight. */
  pickedDay: Day | undefined;
  /** Shows a day. Today is not kept as a date, whoever picks it: the diary goes back to following the calendar. */
  pickDay: (day: Day) => void;
  /**
   * Shows a day and tells a screen reader which one it is, in the words of its heading. For every button away
   * from that heading: the arrows, Today, the Diary tab, a day opened from Trends. Only a day of the strip says
   * by itself that it is picked.
   */
  stepTo: (day: Day) => void;
}

const DiaryDayContext = createContext<DiaryDay | undefined>(undefined);

/** After a break this long nobody remembers which day the diary was left on. */
const LONG_BREAK_MS = 30 * 60_000;

/**
 * The two lines above a day, with nothing said twice: "Today" over the full date, and "Yesterday"
 * or the weekday of an older day over day and month. Each stays on one line next to the buttons,
 * so the header is as high on one day as on the next and nothing below it moves.
 */
export function dayHeading(day: Day, today: Day): { title: string; date: string } {
  const date = dayToDate(day);
  const isToday = day === today;
  return {
    title: isToday || day === addDays(today, -1) ? formatDay(day, today) : date.toLocaleDateString(undefined, { weekday: 'long' }),
    date: date.toLocaleDateString(undefined, isToday ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long' }),
  };
}

/**
 * The day the diary shows. It stands around every screen, not only the tabs: the tab bar logs food
 * for that day, and the screen that saves a meal takes the diary to the day the meal went to.
 *
 * Because food is logged for it, a picked day does not last: it ends at midnight, and when the app
 * is opened again after a longer break. Otherwise breakfast would go to the day that was looked at
 * the evening before. A meal that was started but has no food yet has a day of its own already, and
 * a time of day. It takes the new ones along.
 *
 * `hasDiary` is false while nobody can get to the diary: before the age question, and again once
 * all data was deleted.
 */
export function DiaryDayProvider({ hasDiary = true, children }: { hasDiary?: boolean; children: ReactNode }) {
  const { draft } = useServices();
  const today = useToday();
  const [picked, setPicked] = useState<{ day: Day; on: Day }>();
  // The day also goes with the diary it was picked in, so whoever starts over starts on today.
  if (picked && (!hasDiary || picked.on !== today)) setPicked(undefined);
  const pickDay = (day: Day) => setPicked(day === toDay(new Date()) ? undefined : { day, on: today });
  const stepTo = (day: Day) => {
    pickDay(day);
    const { title, date } = dayHeading(day, toDay(new Date()));
    AccessibilityInfo.announceForAccessibility(`${title}, ${date}`);
  };

  useEffect(() => renewBlank(draft), [draft, today]);

  useEffect(() => {
    let leftAt: number | undefined;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt = Date.now();
      if (state !== 'active') return;
      if (leftAt !== undefined && Date.now() - leftAt >= LONG_BREAK_MS) {
        setPicked(undefined);
        renewBlank(draft);
      }
      leftAt = undefined;
    });
    return () => subscription.remove();
  }, [draft]);

  return <DiaryDayContext value={{ pickedDay: picked?.day, pickDay, stepTo }}>{children}</DiaryDayContext>;
}

export function useDiaryDay(): DiaryDay {
  const value = use(DiaryDayContext);
  if (!value) throw new Error('useDiaryDay needs a DiaryDayProvider above it');
  return value;
}
