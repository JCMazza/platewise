import { itemKcal, itemNutrients, per100gFrom, scaleItem, withGrams, withKnownWeight, type FoodItem, type Nutrients } from '@platewise/core';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSettings } from '@/data/queries';
import { useServices } from '@/services/app-services';
import { Button, Chip, ChipRow, Field, IconButton, NumberField } from '@/ui/controls';
import { describeAmount, describeSource, formatKcal, formatKcalRange, formatNumber, parseAmount } from '@/ui/format';
import { Icon } from '@/ui/icon';
import { Card, Row } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { space, TOUCH } from '@/ui/theme';

const GRAM_STEP = 10;
const FACTORS = [
  { label: '½×', spoken: 'Half of this', factor: 0.5 },
  { label: '1½×', spoken: 'One and a half times this', factor: 1.5 },
  { label: '2×', spoken: 'Twice this', factor: 2 },
] as const;
const VALUES = [
  { key: 'kcal', label: 'Calories (kcal)' },
  { key: 'protein', label: 'Protein (g)' },
  { key: 'carbs', label: 'Carbs (g)' },
  { key: 'fat', label: 'Fat (g)' },
] as const;

export function ItemCard({ item, isLocked }: { item: FoodItem; isLocked: boolean }) {
  const { hideNumbers } = useSettings();
  const [isOpen, setIsOpen] = useState(false);
  const range = formatKcalRange(itemKcal(item));
  const amount = describeAmount(item);
  const energy = formatKcal(itemNutrients(item).kcal);
  const detail = hideNumbers ? amount : `${amount} · ${energy}${range ? ` (${range})` : ''}`;

  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, ${detail}`}
        accessibilityHint={isOpen ? 'Closes the details' : 'Opens the amount and values for editing'}
        accessibilityState={{ expanded: isOpen }}
        onPress={() => setIsOpen(!isOpen)}
        style={({ pressed }) => [styles.header, { opacity: pressed ? 0.6 : 1 }]}>
        <View style={styles.grow}>
          <AppText variant="heading">{item.name}</AppText>
          <AppText color="textMuted">{detail}</AppText>
        </View>
        <Icon name={isOpen ? 'up' : 'down'} color="textMuted" />
      </Pressable>
      {item.confidence === 'low' ? <AppText variant="small">Hard to tell from here. Please check the name and amount.</AppText> : null}
      {item.assumption ? (
        <AppText variant="small" color="textMuted">
          {item.assumption}
        </AppText>
      ) : null}
      <AppText variant="small" color="textMuted">
        {describeSource(item.source)}
      </AppText>
      {isOpen && !isLocked ? <ItemEditor item={item} /> : null}
    </Card>
  );
}

function ItemEditor({ item }: { item: FoodItem }) {
  const { draft } = useServices();
  const { hideNumbers } = useSettings();
  const [name, setName] = useState(item.name);
  const [showsValues, setShowsValues] = useState(false);
  const { updateItem, removeItem } = draft.getState();
  const grams = item.grams.likely;
  const portion = itemNutrients(item);

  const setValue = (key: keyof Nutrients, value: number) =>
    updateItem({ ...item, per100g: per100gFrom({ ...portion, [key]: value }, grams), source: { kind: 'custom' } });

  return (
    <View style={styles.editor}>
      {item.weightUnknown ? <PortionWeight item={item} /> : (
      <Row style={styles.stepper}>
        <IconButton icon="remove" label={`${GRAM_STEP} grams less`} onPress={() => updateItem(withGrams(item, grams - GRAM_STEP))} />
        <View style={styles.grow}>
          <NumberField label="Amount (g)" value={grams} onChange={(value) => updateItem(withGrams(item, value))} />
        </View>
        <IconButton icon="add" label={`${GRAM_STEP} grams more`} onPress={() => updateItem(withGrams(item, grams + GRAM_STEP))} />
      </Row>
      )}
      <ChipRow label="Portion">
        {FACTORS.map(({ label, spoken, factor }) => (
          <Chip key={label} label={label} accessibilityLabel={spoken} onPress={() => updateItem(scaleItem(item, factor))} />
        ))}
        {item.portions.map((option) => (
          <Chip
            key={option.label}
            label={`${option.label} (${formatNumber(option.grams)} g)`}
            onPress={() => updateItem(withGrams(item, option.grams))}
          />
        ))}
      </ChipRow>
      <Field
        label="Name"
        hint="Changes the name only. Use “Something not right?” below to look the food up again."
        value={name}
        maxLength={200}
        onChangeText={(text) => {
          setName(text);
          if (text.trim()) updateItem({ ...item, name: text.trim() });
        }}
      />
      {hideNumbers || grams <= 0 ? null : showsValues ? (
        <View style={styles.values}>
          {VALUES.map(({ key, label }) => (
            <NumberField key={key} label={label} value={portion[key]} onChange={(value) => setValue(key, value)} />
          ))}
        </View>
      ) : (
        <Button variant="plain" label="Change calories and macros" onPress={() => setShowsValues(true)} />
      )}
      <Button variant="danger" label="Remove" onPress={() => removeItem(item.id)} />
    </View>
  );
}

/** For values entered without a weight. Set only when typing ends: each digit would rescale the item. */
function PortionWeight({ item }: { item: FoodItem }) {
  const { draft } = useServices();
  const [text, setText] = useState('');
  return (
    <Field
      label="Weight (g), if you know it"
      hint="The values you entered stay the same."
      keyboardType="decimal-pad"
      value={text}
      onChangeText={setText}
      onEndEditing={() => {
        const grams = parseAmount(text);
        if (grams) draft.getState().updateItem(withKnownWeight(item, grams));
      }}
    />
  );
}

const styles = StyleSheet.create({
  header: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.md },
  grow: { flex: 1, gap: 2 },
  editor: { gap: space.lg, paddingTop: space.sm },
  stepper: { alignItems: 'flex-end' },
  values: { gap: space.md },
});
