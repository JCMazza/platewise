import type { Nutrients, Target } from '@platewise/core';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatCount, formatKcal, formatNumber } from '@/ui/format';
import { Icon } from '@/ui/icon';
import { ProgressRing } from '@/ui/progress-ring';
import { AppText } from '@/ui/text';
import { radius, space, TOUCH, useColors } from '@/ui/theme';

const RING = 96;

/**
 * The headline of a day: what was eaten and, with a target, how that compares. The ring stops at full
 * and never changes colour: going over is a number to read, not a fault.
 */
export function DayHero({
  total,
  target,
  mealCount,
  onSetTarget,
}: {
  total: Nutrients;
  target: Target | null;
  mealCount: number;
  onSetTarget: () => void;
}) {
  const colors = useColors();
  const share = target ? total.kcal / target.kcal : 0;
  const meals = formatCount(mealCount, 'meal');

  return (
    <LinearGradient colors={[colors.hero, colors.heroEnd]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
      <View
        accessible
        accessibilityLabel={`${formatKcal(total.kcal)}${target ? ` of about ${formatKcal(target.kcal)}` : ''}, ${meals}`}
        style={styles.numbers}>
        <AppText variant="small" color="onHeroMuted">
          {mealCount === 0 ? 'Logged' : `${meals} logged`}
        </AppText>
        <View style={styles.headline}>
          {/* A number has no place to break, so it never takes a second line: where it is given less room than it needs, it is drawn smaller. */}
          <AppText variant="hero" color="onHero" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {formatNumber(total.kcal)}
          </AppText>
          <AppText color="onHeroMuted">kcal</AppText>
        </View>
        {target ? <AppText color="onHeroMuted">of about {formatNumber(target.kcal)}</AppText> : null}
      </View>
      {target ? (
        <ProgressRing value={share} size={RING} stroke={10} color={colors.heroAccent} track={colors.heroTrack}>
          <AppText variant="value" color="onHero" maxFontSizeMultiplier={1.2}>
            {formatNumber(share * 100)}%
          </AppText>
        </ProgressRing>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Set a target"
          accessibilityHint="Optional"
          onPress={onSetTarget}
          style={({ pressed }) => [styles.setTarget, { backgroundColor: colors.heroTrack, opacity: pressed ? 0.7 : 1 }]}>
          <Icon name="target" color="onHero" size={18} />
          {/* The offer grows less with the text size than the number it stands next to, like the ring in its place. */}
          <AppText variant="label" color="onHero" maxFontSizeMultiplier={1.2}>
            Set a target
          </AppText>
        </Pressable>
      )}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.lg, borderRadius: radius.lg, padding: space.xl, overflow: 'hidden' },
  // The numbers ask for the width of their words and take what is left over. So on a narrow phone or with large text,
  // where the ring or the pill does not fit beside them, it moves to a line of its own below instead of squeezing them.
  numbers: { flexGrow: 1, gap: 2 },
  headline: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, flexWrap: 'wrap' },
  setTarget: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.full, paddingHorizontal: space.lg },
});
