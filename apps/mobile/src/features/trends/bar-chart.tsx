import type { DayTotal } from '@platewise/core';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatDay, formatKcal } from '@/ui/format';
import { AppText } from '@/ui/text';
import { space, useColors } from '@/ui/theme';

const PLOT_HEIGHT = 160;
const MAX_BAR_WIDTH = 28;

/** Calories per day. A day without entries stays empty: it is missing data, not a day of 0 kcal. */
export function BarChart({ days, today }: { days: DayTotal[]; today: string }) {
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
      <View style={[styles.plot, { borderBottomColor: colors.border }]}>
        {days.map(({ day, total }) => (
          <Pressable
            key={day}
            accessibilityRole="button"
            accessibilityLabel={`${formatDay(day, today)}, ${total ? formatKcal(total.kcal) : 'nothing logged'}`}
            accessibilityState={{ selected: day === selected?.day }}
            onPress={() => setPicked(day)}
            style={styles.column}>
            {total ? (
              <View
                style={[
                  styles.bar,
                  {
                    height: Math.max(2, (total.kcal / highest) * PLOT_HEIGHT),
                    backgroundColor: colors.primary,
                    opacity: day === selected?.day ? 1 : 0.55,
                  },
                ]}
              />
            ) : null}
          </Pressable>
        ))}
      </View>
      <View style={styles.axis}>
        <AppText variant="small" color="textMuted">
          {first ? formatDay(first.day, today) : ''}
        </AppText>
        <AppText variant="small" color="textMuted">
          {last ? formatDay(last.day, today) : ''}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { gap: space.sm },
  plot: { height: PLOT_HEIGHT, flexDirection: 'row', borderBottomWidth: 1 },
  // The whole column can be tapped, so short bars are as easy to hit as tall ones.
  column: { flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 1 },
  bar: { width: '100%', maxWidth: MAX_BAR_WIDTH, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
});
