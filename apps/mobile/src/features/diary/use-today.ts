import { addDays, dayToDate, toDay, type Day } from '@platewise/core';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** Today's date, kept right while the app stays open past midnight or returns from the background. */
export function useToday(): Day {
  const [today, setToday] = useState(() => toDay(new Date()));

  useEffect(() => {
    const refresh = () => setToday(toDay(new Date()));
    const midnight = dayToDate(addDays(today, 1));
    midnight.setHours(0, 0, 1, 0);
    const timer = setTimeout(refresh, Math.max(1000, midnight.getTime() - Date.now()));
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [today]);

  return today;
}
