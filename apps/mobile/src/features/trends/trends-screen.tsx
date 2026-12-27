import type { Day } from '@platewise/core';
import { useRouter, useScrollToTop } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, type ScrollViewInstance } from 'react-native';
import { useSettings, useTrend } from '@/data/queries';
import { useDiaryDay } from '@/features/diary/diary-day';
import { NutritionSummary } from '@/features/diary/nutrition-summary';
import { useToday } from '@/features/diary/use-today';
import { Segmented } from '@/ui/controls';
import { formatCount } from '@/ui/format';
import { Card, EmptyState, IconTile, Row, Screen, ScreenTitle, Section } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { BarChart } from './bar-chart';

const RANGES = [
  { value: '7', label: formatCount(7, 'day') },
  { value: '30', label: formatCount(30, 'day') },
] as const;

export function TrendsScreen() {
  const router = useRouter();
  const { target, hideNumbers } = useSettings();
  const { stepTo } = useDiaryDay();
  const [range, setRange] = useState<(typeof RANGES)[number]['value']>('7');
  const today = useToday();
  // Right after the period is switched this is still the trend of the other period, until the new one
  // is read. So everything the screen says about it comes from the trend itself, its number of days too.
  const { data: trend } = useTrend(today, Number(range));

  /** Shows a day of the chart in the diary. */
  const openDay = (day: Day) => {
    stepTo(day);
    router.navigate('/');
  };

  const scroll = useRef<ScrollViewInstance>(null);
  useScrollToTop(scroll);

  return (
    <Screen inTabs scrollRef={scroll}>
      <ScreenTitle title="Trends" />
      <Segmented label="Period" options={RANGES} value={range} onChange={setRange} />
      {!trend ? null : trend.loggedDays === 0 ? (
        <EmptyState icon="trends" title="Nothing to show yet" text="Your trends appear here once you have logged a meal in this period." />
      ) : hideNumbers ? (
        // Without numbers there is no chart and no average: what is left to say is how often the diary was used, today included.
        <Section title="Your diary">
          <Card>
            <Row>
              <IconTile icon="calendar" />
              <AppText balanced style={styles.grow}>
                {`You logged on ${trend.loggedDays} of ${formatCount(trend.days.length, 'day')}.`}
              </AppText>
            </Row>
          </Card>
        </Section>
      ) : (
        <>
          <Section title="Calories per day">
            <Card>
              <BarChart key={range} days={trend.days} today={today} onOpenDay={openDay} />
            </Card>
          </Section>
          <Section title="Daily average">
            <Card>
              {trend.average ? (
                <>
                  <NutritionSummary total={trend.average} target={target} />
                  <AppText variant="small" color="textMuted" balanced>
                    {`Based on ${trend.averagedDays} of ${formatCount(trend.fullDays, 'day')}. Today and empty days are left out.`}
                  </AppText>
                </>
              ) : (
                // No full day has entries, so today is the one that does. Tomorrow it is a full day itself, and the average is there.
                <AppText color="textMuted" balanced>
                  Your average appears tomorrow. Today is not over yet, so it is not counted.
                </AppText>
              )}
            </Card>
          </Section>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
});
