import { toDay, type Day } from '@platewise/core';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** Whatever the time zone, and also on the night of a clock change, midnight falls on a quarter of an hour of the world clock. */
const QUARTER_MS = 15 * 60_000;

/** Today's date, kept right while the app stays open past midnight or returns from the background, also after a flight to another time zone. */
export function useToday(): Day {
  const [today, setToday] = useState(() => toDay(new Date()));

  useEffect(() => {
    const refresh = () => setToday(toDay(new Date()));
    let timer: ReturnType<typeof setTimeout>;
    const waitForTheQuarter = () => {
      timer = setTimeout(
        () => {
          refresh();
          waitForTheQuarter();
        },
        // A second later, because a timer may go off a little early.
        QUARTER_MS - (Date.now() % QUARTER_MS) + 1000,
      );
    };
    waitForTheQuarter();
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  return today;
}
