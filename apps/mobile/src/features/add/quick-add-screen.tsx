import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSettings } from '@/data/queries';
import { customItem } from '@/features/draft/draft-store';
import { useServices } from '@/services/app-services';
import { Button, Field } from '@/ui/controls';
import { parseAmount } from '@/ui/format';
import { Card, Screen, Section } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { space } from '@/ui/theme';
import { useSideBySide } from '@/ui/use-side-by-side';

/**
 * `label` is what a screen reader says. `shown` stands above the field: shorter where the name of the
 * group already says "optional, in grams", so that three fields fit next to each other.
 */
const AMOUNTS = {
  kcal: { label: 'Calories (kcal)', shown: 'Calories (kcal)' },
  protein: { label: 'Protein (g), optional', shown: 'Protein' },
  carbs: { label: 'Carbs (g), optional', shown: 'Carbs' },
  fat: { label: 'Fat (g), optional', shown: 'Fat' },
  grams: { label: 'Weight of the portion (g), optional', shown: 'Weight of the portion' },
} as const;
type AmountKey = keyof typeof AMOUNTS;
const AMOUNT_KEYS = Object.keys(AMOUNTS) as AmountKey[];
const MACROS = ['protein', 'carbs', 'fat'] as const;

export function QuickAddScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ name?: string }>();
  const { draft, newId } = useServices();
  const { hideNumbers } = useSettings();
  const sideBySide = useSideBySide();
  const [name, setName] = useState(params.name ?? '');
  const [texts, setTexts] = useState<Partial<Record<AmountKey, string>>>({});
  /** A slow phone takes a moment to leave the screen, and a second tap must not add the same again. */
  const handled = useRef(false);

  const amount = (key: AmountKey) => (texts[key]?.trim() ? parseAmount(texts[key]) : undefined);
  const invalid = AMOUNT_KEYS.filter((key) => texts[key]?.trim() && amount(key) === undefined);
  const kcal = amount('kcal');
  const grams = amount('grams');
  const canAdd = name.trim() !== '' && (hideNumbers || kcal !== undefined) && invalid.length === 0 && grams !== 0;

  const add = () => {
    if (handled.current) return;
    handled.current = true;
    const portion = { kcal: kcal ?? 0, protein: amount('protein') ?? 0, carbs: amount('carbs') ?? 0, fat: amount('fat') ?? 0, fiber: 0 };
    const item = customItem(newId(), name.trim(), portion, grams);
    draft.getState().addItem(kcal === undefined ? { ...item, assumption: 'Calories were not entered.' } : item, 'manual');
    router.dismissTo('/review');
  };

  const field = (key: AmountKey) => (
    <Field
      label={AMOUNTS[key].shown}
      accessibilityLabel={AMOUNTS[key].label}
      keyboardType="decimal-pad"
      value={texts[key] ?? ''}
      onChangeText={(text) => setTexts((current) => ({ ...current, [key]: text }))}
      error={invalid.includes(key) ? 'Please enter a number' : undefined}
    />
  );

  return (
    <Screen footer={<Button label="Add" disabled={!canAdd} onPress={add} />}>
      <AppText color="textMuted">
        {hideNumbers ? 'Name what you had. The weight is optional.' : 'Enter the values for the portion you had. They are kept exactly as you type them.'}
      </AppText>
      {/* What every entry needs: a name and, unless numbers are hidden, its calories. */}
      <Card style={styles.form}>
        <Field label="Name" value={name} onChangeText={setName} maxLength={200} autoFocus={!params.name} />
        {hideNumbers ? null : field('kcal')}
      </Card>
      <Section title="Optional, in grams">
        <Card style={styles.form}>
          {hideNumbers ? null : (
            <View style={sideBySide ? styles.macros : styles.form}>
              {MACROS.map((key) => (
                <View key={key} style={sideBySide ? styles.macro : undefined}>
                  {field(key)}
                </View>
              ))}
            </View>
          )}
          {field('grams')}
        </Card>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // A label and its field sit closer together than two fields do.
  form: { gap: space.lg },
  // Aligned at the top, so that a message under one field leaves the other two where they are.
  macros: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  macro: { flex: 1 },
});
