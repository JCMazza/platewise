import type { Estimate, Nutrients, Target } from '@platewise/core';
import { StyleSheet, View } from 'react-native';
import { useSettings } from '@/data/queries';
import { formatKcal, formatKcalRange, formatNumber } from '@/ui/format';
import { ProgressBar, Row } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { space, useColors } from '@/ui/theme';

/** Totals for a day or a meal. Colours never signal "over": the numbers are information, not a verdict. */
export function NutritionSummary({ total, range, target }: { total: Nutrients; range?: Estimate; target?: Target | null }) {
  const colors = useColors();
  const { hideNumbers } = useSettings();
  if (hideNumbers) return null;

  const rangeText = range && formatKcalRange(range);
  const macros = [
    { key: 'protein', label: 'Protein', color: colors.protein },
    { key: 'carbs', label: 'Carbs', color: colors.carbs },
    { key: 'fat', label: 'Fat', color: colors.fat },
  ] as const;
  const macroTotal = total.protein + total.carbs + total.fat;

  return (
    <View style={styles.summary}>
      <View accessible accessibilityLabel={`${formatKcal(total.kcal)}${target ? ` of about ${formatKcal(target.kcal)}` : ''}${rangeText ? `, estimated range ${rangeText}` : ''}`}>
        <Row style={styles.headline}>
          <AppText variant="hero">{formatNumber(total.kcal)}</AppText>
          <AppText color="textMuted">{target ? `of about ${formatKcal(target.kcal)}` : 'kcal'}</AppText>
        </Row>
        {rangeText ? <AppText color="textMuted">Estimated range {rangeText}</AppText> : null}
      </View>
      {target ? <ProgressBar value={total.kcal / target.kcal} color={colors.primary} /> : null}
      <Row style={styles.macros}>
        {macros.map(({ key, label, color }) => {
          const grams = `${formatNumber(total[key])} g`;
          const goal = target ? ` / ${formatNumber(target[key])} g` : '';
          return (
            <View key={key} accessible accessibilityLabel={`${label} ${grams}${target ? ` of ${formatNumber(target[key])} g` : ''}`} style={styles.macro}>
              <AppText variant="small" color="textMuted">
                {label}
              </AppText>
              <AppText variant="label">
                {grams}
                <AppText variant="small" color="textMuted">
                  {goal}
                </AppText>
              </AppText>
              <ProgressBar value={target ? total[key] / target[key] : macroTotal > 0 ? total[key] / macroTotal : 0} color={color} />
            </View>
          );
        })}
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { gap: space.lg },
  headline: { alignItems: 'baseline', gap: space.sm, flexWrap: 'wrap' },
  macros: { gap: space.lg, alignItems: 'flex-start' },
  macro: { flex: 1, gap: space.xs },
});
