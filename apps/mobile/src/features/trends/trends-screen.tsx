import { useState } from 'react';
import { useSettings, useTrend } from '@/data/queries';
import { NutritionSummary } from '@/features/diary/nutrition-summary';
import { useToday } from '@/features/diary/use-today';
import { Choice } from '@/ui/controls';
import { Card, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { BarChart } from './bar-chart';

const RANGES = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
] as const;

export function TrendsScreen() {
  const { hideNumbers } = useSettings();
  const [range, setRange] = useState<(typeof RANGES)[number]['value']>('7');
  const today = useToday();
  const { data: trend } = useTrend(today, Number(range));

  return (
    <Screen inTabs>
      <AppText variant="title">Trends</AppText>
      <Choice label="Period" options={RANGES} value={range} onChange={setRange} />
      {trend ? (
        trend.average ? (
          <>
            {hideNumbers ? null : (
              <Card>
                <AppText variant="heading">Calories per day</AppText>
                <BarChart key={range} days={trend.days} today={today} />
              </Card>
            )}
            <Card>
              <AppText variant="heading">{hideNumbers ? 'Your diary' : 'Daily average'}</AppText>
              <NutritionSummary total={trend.average} />
              <AppText variant="small" color="textMuted">
                {hideNumbers
                  ? `You logged on ${trend.loggedDays} of ${range} days.`
                  : `Based on ${trend.loggedDays} of ${range} days with entries. Empty days are left out.`}
              </AppText>
            </Card>
          </>
        ) : (
          <Card>
            <AppText variant="heading">Nothing to show yet</AppText>
            <AppText color="textMuted">Your averages appear here once you have logged a meal in this period.</AppText>
          </Card>
        )
      ) : null}
    </Screen>
  );
}
