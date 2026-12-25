import type { Day, DayTotal } from '@platewise/core';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '@/ui/controls';
import { formatDay, formatKcal } from '@/ui/format';
import { haptic } from '@/ui/haptics';
import { AppText } from '@/ui/text';
import { radius, space, useColors } from '@/ui/theme';

const PLOT_HEIGHT = 160;
/** The highest bar stops short of the top, so the tint behind the selected day shows above every bar. */
const BAR_SPACE = PLOT_HEIGHT - space.md;
/** Thin bars with air between them. Seven days would otherwise turn into seven blocks. */
const MAX_BAR_WIDTH = 24;
/** A day with very little on it still has to read as a bar, and so as a day with entries. */
const MIN_BAR_HEIGHT = 4;
const BAR_RADIUS = 4;
/**
 * How strongly the days that are not selected are drawn. At 0.7 the bars keep a contrast of 3.3:1 against
 * the light card and 5.4:1 against the dark one. Below 0.65 the light one no longer reaches the 3:1 a chart
 * needs. Exported so that a test can hold the palette to it.
 */
export const RESTING_OPACITY = 0.7;

/**
 * Calories per day. A day without entries stays empty: it is missing data, not a day of 0 kcal. It can be picked and
 * opened like the others, since that is where a forgotten meal goes. `onOpenDay` is told which day it is.
 */
export function BarChart({ days, today, onOpenDay }: { days: DayTotal[]; today: string; onOpenDay: (day: Day) => void }) {
  const colors = useColors();
  const [picked, setPicked] = useState<string>();
  const highest = Math.max(1, ...days.map(({ total }) => total?.kcal ?? 0));
  const selected = days.find(({ day }) => day === picked) ?? days.findLast(({ total }) => total);
  const first = days[0];
  const last = days.at(-1);

  return (
    <View style={styles.chart}>
      <AppText variant="label" accessibilityLiveRegion="polite">
        {selected ? `${formatDay(selected.day, today)}: ${selected.total ? formatKcal(selected.total.kcal) : 'nothing logged'}` : ' '}
      </AppText>
      {selected ? (
        <View style={styles.open}>
          <Button variant="plain" size="small" label="Open this day" onPress={() => onOpenDay(selected.day)} />
        </View>
      ) : null}
      <View style={[styles.plot, { borderBottomColor: colors.border }]}>
        {days.map(({ day, total }) => {
          const isSelected = day === selected?.day;
          return (
            <Pressable
              key={day}
              accessibilityRole="button"
              accessibilityLabel={`${formatDay(day, today)}, ${total ? formatKcal(total.kcal) : 'nothing logged'}`}
              accessibilityState={{ selected: isSelected }}
              onPress={() => {
                if (!isSelected) haptic.select();
                setPicked(day);
              }}
              style={[styles.column, isSelected && { backgroundColor: colors.primarySoft }]}>
              {total ? (
                <View
                  style={[
                    styles.bar,
                    {
                      height: Math.max(MIN_BAR_HEIGHT, (total.kcal / highest) * BAR_SPACE),
                      backgroundColor: colors.primary,
                      opacity: isSelected ? 1 : RESTING_OPACITY,
                    },
                  ]}
                />
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <View style={styles.axis}>
        <AppText variant="small" color="textMuted" style={styles.axisLabel}>
          {first ? formatDay(first.day, today) : ''}
        </AppText>
        <AppText variant="small" color="textMuted" style={[styles.axisLabel, styles.axisEnd]}>
          {last ? formatDay(last.day, today) : ''}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { gap: space.sm },
  // A plain button keeps room around its words. Moved left by that much, the words start where the line above starts.
  open: { marginLeft: -space.lg },
  plot: { height: PLOT_HEIGHT, flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  // The whole column can be tapped, so short bars are as easy to hit as tall ones. The selected one is tinted
  // from the axis to the top: that shows which day the line above is about, also when the day has no bar.
  column: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 1,
    borderTopLeftRadius: radius.sm,
    borderTopRightRadius: radius.sm,
  },
  // Round where the value ends, square where it stands on the axis.
  bar: { width: '100%', maxWidth: MAX_BAR_WIDTH, borderTopLeftRadius: BAR_RADIUS, borderTopRightRadius: BAR_RADIUS },
  axis: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  // Two long dates at a large text size share the line instead of running into each other.
  axisLabel: { flexShrink: 1 },
  axisEnd: { textAlign: 'right' },
});
