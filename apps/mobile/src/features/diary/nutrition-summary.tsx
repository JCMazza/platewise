import type { Estimate, Nutrients, Target } from '@platewise/core';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSettings } from '@/data/queries';
import { formatGrams, formatKcal, formatKcalRange, formatNumber } from '@/ui/format';
import { ProgressBar, Row } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { BAR, radius, space, useColors } from '@/ui/theme';
import { useContentWidth, useSideBySide } from '@/ui/use-side-by-side';

/** Each has a colour of the same name in the theme. */
const MACROS = [
  { key: 'protein', label: 'Protein' },
  { key: 'carbs', label: 'Carbs' },
  { key: 'fat', label: 'Fat' },
] as const;

/** What a column with a target needs at the normal text size: “157 g / 250” is 74 wide, and “1,249 g / 1,249” is 98. */
const COLUMN = 76;
const COLUMN_OF_THOUSANDS = 99;

/** Totals for a meal or an average day. Colours never signal "over": the numbers are information, not a verdict. */
export function NutritionSummary({ total, range, target }: { total: Nutrients; range?: Estimate; target?: Target | null }) {
  const colors = useColors();
  const { hideNumbers } = useSettings();
  const rangeText = range && formatKcalRange(range);
  // The range is over with the first digit of an amount that somebody types further down. Its line stays, or everything
  // below would move up under their finger.
  const [hadRange, setHadRange] = useState(false);
  if (rangeText && !hadRange) setHadRange(true);
  if (hideNumbers) return null;

  return (
    <View style={styles.summary}>
      <View accessible accessibilityLabel={`${formatKcal(total.kcal)}${target ? ` of about ${formatKcal(target.kcal)}` : ''}${rangeText ? `, estimated range ${rangeText}` : ''}`}>
        <Row style={styles.headline}>
          <AppText variant="hero">{formatNumber(total.kcal)}</AppText>
          <AppText color="textMuted">{target ? `of about ${formatKcal(target.kcal)}` : 'kcal'}</AppText>
        </Row>
        {rangeText || hadRange ? (
          // Balanced, because a line may also end at the dash in the middle of the range.
          <AppText variant="small" color="textMuted" balanced>
            {rangeText ? `Estimated range ${rangeText}` : 'Based on the amounts below'}
          </AppText>
        ) : null}
      </View>
      {target ? <ProgressBar value={total.kcal / target.kcal} color={colors.primary} /> : null}
      <MacroRow total={total} target={target} />
    </View>
  );
}

/**
 * Protein, carbs and fat. With a target each has a bar of its own that shows the way to it. Without one they share a
 * single bar, which shows what the meal or the day is made of.
 */
export function MacroRow({ total, target }: { total: Nutrients; target?: Target | null }) {
  const colors = useColors();
  const inColumns = useThreeColumns(target);
  if (!target) return <MacroSplit total={total} />;
  return (
    <View style={inColumns ? styles.columns : styles.rows}>
      {MACROS.map(({ key, label }) => {
        const grams = formatGrams(total[key]);
        const goal = formatNumber(target[key]);
        return (
          <View key={key} accessible accessibilityLabel={`${label} ${grams} of ${goal} g`} style={inColumns ? styles.column : styles.stack}>
            <View style={inColumns ? styles.stack : styles.line}>
              <AppText variant="small" color="textMuted">
                {label}
              </AppText>
              {/* The number and its target stay on one line. The rare day with thousands of grams is drawn a little smaller where a column is narrow. */}
              <AppText variant="value" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {grams}
                <AppText variant="small" color="textMuted">
                  {`\u00a0/\u00a0${goal}`}
                </AppText>
              </AppText>
            </View>
            {/* As the number above it reads: 0 g has no bar. */}
            <ProgressBar value={Math.round(total[key]) / target[key]} color={colors[key]} />
          </View>
        );
      })}
    </View>
  );
}

/**
 * Whether the three fit next to each other in a card, each with its number and its target on one line. That goes by the
 * target and not by what was eaten: so every day looks the same, and one meal more never rearranges the card.
 */
function useThreeColumns(target: Target | null | undefined): boolean {
  const { fontScale } = useWindowDimensions();
  // A card keeps as much room around its content as the screen does.
  const card = useContentWidth() - 2 * space.screen;
  const hasThousands = MACROS.some(({ key }) => target && target[key] >= 1000);
  return (card - 2 * space.lg) / 3 >= (hasThousands ? COLUMN_OF_THOUSANDS : COLUMN) * fontScale;
}

/** One bar for the three, split by grams. The dot in front of each name ties it to its part. */
function MacroSplit({ total }: { total: Nutrients }) {
  const colors = useColors();
  const sideBySide = useSideBySide();
  // The bar is split as the numbers below it read. So 0 g has no part in it, and no gap either.
  const parts = MACROS.map(({ key }) => ({ key, grams: Math.round(total[key]) })).filter(({ grams }) => grams > 0);
  return (
    <View style={styles.split}>
      <View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={[styles.bar, parts.length === 0 && { backgroundColor: colors.sunken }]}>
        {parts.map(({ key, grams }) => (
          <View key={key} style={[styles.part, { flex: grams, backgroundColor: colors[key] }]} />
        ))}
      </View>
      {/* Large text leaves no room for a dot and a name in a third of the width. Each of the three then has a line of its own. */}
      <View style={sideBySide ? styles.columns : styles.lines}>
        {MACROS.map(({ key, label }) => {
          const grams = formatGrams(total[key]);
          return (
            <View key={key} accessible accessibilityLabel={`${label} ${grams}`} style={sideBySide ? styles.column : styles.line}>
              <Row style={styles.name}>
                <View style={[styles.dot, { backgroundColor: colors[key] }]} />
                <AppText variant="small" color="textMuted">
                  {label}
                </AppText>
              </Row>
              <AppText variant="value">{grams}</AppText>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { gap: space.lg },
  headline: { alignItems: 'baseline', gap: space.sm, flexWrap: 'wrap' },
  columns: { flexDirection: 'row', gap: space.lg },
  column: { flex: 1, gap: space.xs },
  // A bar belongs to the words above it, so the next name keeps more distance than the bar does.
  rows: { gap: space.md },
  stack: { gap: space.xs },
  split: { gap: space.md },
  // The card shows between the parts. Only the bar is round, so a part is round just where the bar ends.
  bar: { height: BAR, flexDirection: 'row', gap: 2, borderRadius: radius.full, overflow: 'hidden' },
  // One gram among hundreds would be too thin to see, and its dot would then point to nothing.
  part: { minWidth: space.xs },
  lines: { gap: space.sm },
  // Only the longest numbers in the largest text on the narrowest phone find no room beside the name. They go below it.
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: space.md },
  name: { gap: space.xs + 2 },
  dot: { width: space.sm, height: space.sm, borderRadius: radius.full },
});
