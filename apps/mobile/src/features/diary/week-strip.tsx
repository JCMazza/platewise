import { daysEnding, dayToDate, pageEnding, type Day } from '@platewise/core';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTrend } from '@/data/queries';
import { formatDay } from '@/ui/format';
import { haptic } from '@/ui/haptics';
import { AppText } from '@/ui/text';
import { radius, space, useColors } from '@/ui/theme';
import { useContentWidth } from '@/ui/use-side-by-side';

const DAYS = 7;
/** How wide the circle around a date is. */
const CIRCLE = 40;

/** The spoken name holds the words the button shows, so it can also be picked by voice: "Today, Thu, Dec 24". */
function dayName(day: Day, today: Day): string {
  const shown = dayToDate(day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const named = formatDay(day, today);
  return named === shown ? shown : `${named}, ${shown}`;
}

/**
 * Where the days and their circles go. The first and the last circle end where the cards below end, with the others
 * evenly between them. On a phone 360 wide they are then 47 apart, while a finger needs 48. So the strip reaches a
 * little into the margins of the screen, where every day finds that width, and the circle of a day stands beside the
 * middle of it by what the two differ.
 */
function useStrip() {
  const content = useContentWidth();
  // Any further, and part of an outer circle would lie on the day next to it.
  const reach = Math.max(0, Math.min(space.sm, (content - DAYS * CIRCLE) / 5));
  const difference = (content + 2 * reach) / DAYS - (content - CIRCLE) / (DAYS - 1);
  const middle = (DAYS - 1) / 2;
  return {
    reach,
    /** Moves what a day shows. Both sides together are the same on every day, so the seven still share the strip evenly. */
    paddingOf: (index: number) => {
      const room = middle * Math.abs(difference);
      const offset = (middle - index) * difference;
      return { paddingLeft: room + offset, paddingRight: room - offset };
    },
  };
}

/**
 * Seven days to jump between, with a dot under the ones that have entries. The strip shows whole
 * weeks counted back from today, so it does not move while a day on it is picked.
 */
export function WeekStrip({ day, today, onPick }: { day: Day; today: Day; onPick: (day: Day) => void }) {
  const colors = useColors();
  const end = pageEnding(day, today, DAYS);
  const { data: trend } = useTrend(end, DAYS);
  const logged = new Set(trend?.days.filter(({ total }) => total).map((entry) => entry.day));
  const { reach, paddingOf } = useStrip();

  return (
    // The row has no name and no role of its own: a view that only lays out its children is dropped
    // on the phone, and both with it. Each day says for itself which day it is and whether it is picked.
    <View style={[styles.strip, { marginHorizontal: -reach }]}>
      {daysEnding(end, DAYS).map((entry, index) => {
        const isPicked = entry === day;
        const isToday = entry === today;
        const date = dayToDate(entry);
        return (
          <Pressable
            key={entry}
            accessibilityRole={process.env.EXPO_OS === 'ios' ? 'button' : 'tab'}
            accessibilityLabel={`${dayName(entry, today)}, ${logged.has(entry) ? 'has entries' : 'nothing logged'}`}
            accessibilityState={{ selected: isPicked }}
            onPress={() => {
              if (isPicked) return;
              haptic.select();
              onPick(entry);
            }}
            style={({ pressed }) => [styles.day, paddingOf(index), { opacity: pressed ? 0.6 : 1 }]}>
            <AppText variant="small" color={isPicked ? 'text' : 'textMuted'} maxFontSizeMultiplier={1.3} numberOfLines={1}>
              {date.toLocaleDateString(undefined, { weekday: 'short' })}
            </AppText>
            <View
              style={[
                styles.date,
                isPicked ? { backgroundColor: colors.primary, borderColor: colors.primary } : { borderColor: isToday ? colors.primary : 'transparent' },
              ]}>
              <AppText variant="value" color={isPicked ? 'onPrimary' : isToday ? 'primary' : 'text'} maxFontSizeMultiplier={1.3}>
                {date.getDate()}
              </AppText>
            </View>
            {/* On a day without entries the dot is there and unseen. Without a colour Android would drop it, and once
                the day has entries bring it back with the colour alone: as a square. */}
            <View style={[styles.dot, { backgroundColor: colors.primary, opacity: logged.has(entry) ? 1 : 0 }]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row' },
  day: { flex: 1, alignItems: 'center', gap: space.xs, paddingVertical: space.xs },
  date: { width: CIRCLE, height: CIRCLE, borderRadius: radius.full, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: radius.full },
});
