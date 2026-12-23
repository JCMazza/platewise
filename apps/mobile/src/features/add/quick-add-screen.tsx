import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useSettings } from '@/data/queries';
import { customItem } from '@/features/draft/draft-store';
import { useServices } from '@/services/app-services';
import { Button, Field } from '@/ui/controls';
import { parseAmount } from '@/ui/format';
import { Card, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';

const AMOUNTS = [
  { key: 'kcal', label: 'Calories (kcal)' },
  { key: 'protein', label: 'Protein (g), optional' },
  { key: 'carbs', label: 'Carbs (g), optional' },
  { key: 'fat', label: 'Fat (g), optional' },
  { key: 'grams', label: 'Weight of the portion (g), optional' },
] as const;
type AmountKey = (typeof AMOUNTS)[number]['key'];

export function QuickAddScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ name?: string }>();
  const { draft, newId } = useServices();
  const { hideNumbers } = useSettings();
  const [name, setName] = useState(params.name ?? '');
  const [texts, setTexts] = useState<Partial<Record<AmountKey, string>>>({});

  const amount = (key: AmountKey) => (texts[key]?.trim() ? parseAmount(texts[key]) : undefined);
  const invalid = AMOUNTS.filter(({ key }) => texts[key]?.trim() && amount(key) === undefined);
  const kcal = amount('kcal');
  const grams = amount('grams');
  const canAdd = name.trim() !== '' && (hideNumbers || kcal !== undefined) && invalid.length === 0 && grams !== 0;

  const add = () => {
    const portion = { kcal: kcal ?? 0, protein: amount('protein') ?? 0, carbs: amount('carbs') ?? 0, fat: amount('fat') ?? 0, fiber: 0 };
    const item = customItem(newId(), name.trim(), portion, grams);
    draft.getState().addItem(kcal === undefined ? { ...item, assumption: 'Calories were not entered.' } : item, 'manual');
    router.dismissTo('/review');
  };

  return (
    <Screen footer={<Button label="Add" disabled={!canAdd} onPress={add} />}>
      <Card>
        <AppText color="textMuted">
          {hideNumbers ? 'Name what you had. The weight is optional.' : 'Enter the values for the portion you had. They are kept exactly as you type them.'}
        </AppText>
        <Field label="Name" value={name} onChangeText={setName} maxLength={200} autoFocus={!params.name} />
        {AMOUNTS.filter(({ key }) => !hideNumbers || key === 'grams').map(({ key, label }) => (
          <Field
            key={key}
            label={label}
            keyboardType="decimal-pad"
            value={texts[key] ?? ''}
            onChangeText={(text) => setTexts((current) => ({ ...current, [key]: text }))}
            hint={invalid.some((entry) => entry.key === key) ? 'Please enter a number' : undefined}
          />
        ))}
      </Card>
    </Screen>
  );
}
