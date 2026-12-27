import {
  isExact,
  itemKcal,
  itemNutrients,
  per100gFrom,
  scaleItem,
  withGrams,
  withKnownWeight,
  withUnknownWeight,
  type FoodItem,
  type Nutrients,
} from '@platewise/core';
import { useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSettings } from '@/data/queries';
import { useServices } from '@/services/app-services';
import { Button, Chip, ChipRow, Field, IconButton, NumberField } from '@/ui/controls';
import { amountProblem, describeAmount, describeSource, formatGrams, formatKcal, formatKcalRange, parseAmount } from '@/ui/format';
import { Icon } from '@/ui/icon';
import { Badge, Card, Divider, Row } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { CONTROL, space, TOUCH } from '@/ui/theme';

const GRAM_STEP = 10;
/** Written as decimal numbers. The typeface has no sign like ½: it would come from another font, and look thin beside the digits. */
const FACTORS = [
  { factor: 0.5, spoken: 'Half of this' },
  { factor: 1.5, spoken: 'One and a half times this' },
  { factor: 2, spoken: 'Twice this' },
] as const;
const VALUES = [
  { key: 'kcal', label: 'Calories (kcal)' },
  { key: 'protein', label: 'Protein (g)' },
  { key: 'carbs', label: 'Carbs (g)' },
  { key: 'fat', label: 'Fat (g)' },
] as const;
/** The width that keeps the longest of these labels on one line. Two such fields fit side by side in a card on a phone 360 dp wide. */
const VALUE_FIELD = 108;

/** One food of the meal: what it is and how much, with the editor folded away until it is asked for. */
export function ItemCard({ item, isLocked }: { item: FoodItem; isLocked: boolean }) {
  const { hideNumbers } = useSettings();
  const [isOpen, setIsOpen] = useState(false);
  // What is said above the editor gets shorter while somebody types into it: an amount that is known has no range. The words
  // keep the room they had when the card was opened, or the field would move up under the finger.
  const height = useRef(0);
  const [room, setRoom] = useState(0);
  const amount = describeAmount(item);
  const range = hideNumbers ? undefined : formatKcalRange(itemKcal(item));
  const summary = hideNumbers ? amount : `${amount} · ${formatKcal(itemNutrients(item).kcal)}`;
  const detail = range ? `${summary} (${range})` : summary;

  return (
    <Card>
      <View
        onLayout={({ nativeEvent }) => {
          height.current = nativeEvent.layout.height;
        }}
        style={[styles.words, isOpen && { minHeight: room }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.name}, ${detail}`}
          accessibilityHint={isOpen ? 'Closes the details' : 'Opens the amount and values for editing'}
          accessibilityState={{ expanded: isOpen }}
          hitSlop={space.sm}
          onPress={() => {
            setRoom(height.current);
            setIsOpen(!isOpen);
          }}
          style={({ pressed }) => [styles.header, { opacity: pressed ? 0.6 : 1 }]}>
          <View style={styles.title}>
            <AppText variant="heading">{item.name}</AppText>
            {/* Two texts, so a narrow screen moves the whole range to the next line instead of breaking it in the middle. */}
            <View style={styles.facts}>
              <AppText variant="value" color="textMuted">
                {summary}
              </AppText>
              {range ? (
                <AppText variant="small" color="textMuted">
                  {`(${range})`}
                </AppText>
              ) : null}
            </View>
          </View>
          <Icon name={isOpen ? 'up' : 'down'} color="textMuted" size={18} />
        </Pressable>
        <View style={styles.notes}>
          {item.confidence === 'low' ? (
            <View style={styles.lines}>
              <Badge label="Please check" tone="primary" />
              {/* A product is known by its barcode. What does not fit about its values is said in the line below. */}
              {item.source.kind === 'open-food-facts' ? null : (
                <AppText variant="small">Hard to tell from here. Please check the name and amount.</AppText>
              )}
            </View>
          ) : null}
          <View style={styles.lines}>
            {item.assumption ? (
              <AppText variant="small" color="textMuted">
                {item.assumption}
              </AppText>
            ) : null}
            <AppText variant="small" color="textMuted">
              {describeSource(item.source)}
            </AppText>
          </View>
        </View>
      </View>
      {isOpen && !isLocked ? <ItemEditor item={item} /> : null}
    </Card>
  );
}

function ItemEditor({ item }: { item: FoodItem }) {
  const { draft } = useServices();
  const { hideNumbers } = useSettings();
  const { fontScale } = useWindowDimensions();
  const [name, setName] = useState(item.name);
  const [showsValues, setShowsValues] = useState(false);
  // The first digit already makes a missing weight a known one. Its field stays all the same, until the typing is over.
  const [isWeighing, setIsWeighing] = useState(false);
  const { updateItem, removeItem } = draft.getState();
  const grams = item.grams.likely;
  const portion = itemNutrients(item);
  // Only what was said counts: an estimate that comes to the weight of a cup by chance is not a cup.
  const chosen = isExact(item.grams) ? item.portions.find((option) => option.grams === grams) : undefined;

  // What does not fit in the entry of a product is settled once somebody types what its label says.
  const isOddProduct = item.source.kind === 'open-food-facts' && item.confidence === 'low';
  const settled = isOddProduct ? ({ confidence: 'high', assumption: undefined } as const) : undefined;
  const setValue = (key: keyof Nutrients, value: number) =>
    updateItem({ ...item, ...settled, per100g: per100gFrom({ ...portion, [key]: value }, grams), source: { kind: 'custom' } });

  /**
   * For the buttons that change the amount. The new amount shows in the field and in the heading of
   * the card, away from the button that was pressed, so a screen reader is told what it is now. It
   * is read from the changed food and not worked out here: the amount never goes below zero.
   */
  const setAmount = (changed: FoodItem) => {
    setIsWeighing(false);
    updateItem(changed);
    AccessibilityInfo.announceForAccessibility(describeAmount(changed));
  };

  return (
    <View style={styles.editor}>
      <Divider />
      {item.weightUnknown || isWeighing ? (
        <PortionWeight
          item={item}
          isTyping={isWeighing}
          onChange={(weighed) => {
            setIsWeighing(true);
            updateItem(weighed);
          }}
          onDone={() => setIsWeighing(false)}
        />
      ) : (
        <View style={styles.field}>
          <AppText variant="label">Amount (g)</AppText>
          <Row style={styles.stepper}>
            <View style={styles.grow}>
              <NumberField label="Amount (g)" labelHidden value={grams} onChange={(value) => updateItem(withGrams(item, value))} />
            </View>
            <Row style={styles.steps}>
              <IconButton variant="tonal" icon="remove" label={`${GRAM_STEP} grams less`} onPress={() => setAmount(withGrams(item, grams - GRAM_STEP))} />
              <IconButton variant="tonal" icon="add" label={`${GRAM_STEP} grams more`} onPress={() => setAmount(withGrams(item, grams + GRAM_STEP))} />
            </Row>
          </Row>
        </View>
      )}
      <View style={styles.field}>
        <AppText variant="label">Portion</AppText>
        <ChipRow label="Portion">
          {FACTORS.map(({ factor, spoken }) => (
            <Chip key={factor} label={`${factor.toLocaleString()}×`} accessibilityLabel={spoken} onPress={() => setAmount(scaleItem(item, factor))} />
          ))}
          {item.portions.map((option) => (
            <Chip
              key={option.label}
              label={`${option.label} (${formatGrams(option.grams)})`}
              selected={option === chosen}
              onPress={() => setAmount(withGrams(item, option.grams))}
            />
          ))}
        </ChipRow>
      </View>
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
            // Larger text needs wider fields, so the grid of two columns becomes one column by itself.
            <View key={key} style={[styles.value, { flexBasis: VALUE_FIELD * fontScale }]}>
              <NumberField label={label} value={portion[key]} onChange={(value) => setValue(key, value)} />
            </View>
          ))}
        </View>
      ) : (
        <Button variant="plain" label="Change calories and macros" onPress={() => setShowsValues(true)} />
      )}
      <Divider />
      <Button variant="danger" icon="trash" label="Remove" onPress={() => removeItem(item.id)} />
    </View>
  );
}

/**
 * For values entered without a weight. They stay the same whatever it is, so each digit counts at
 * once: the meal can be saved with the cursor still in the field, and that alone does not end the typing.
 */
function PortionWeight({
  item,
  isTyping,
  onChange,
  onDone,
}: {
  item: FoodItem;
  isTyping: boolean;
  onChange: (weighed: FoodItem) => void;
  onDone: () => void;
}) {
  const [text, setText] = useState('');
  return (
    <Field
      label="Weight (g), if you know it"
      hint="The values you entered stay the same."
      error={amountProblem(text, { isTyping })}
      keyboardType="decimal-pad"
      value={text}
      onChangeText={(next) => {
        setText(next);
        const grams = parseAmount(next);
        onChange(grams ? withKnownWeight(item, grams) : withUnknownWeight(item));
      }}
      onEndEditing={onDone}
    />
  );
}

const styles = StyleSheet.create({
  words: { gap: space.md },
  header: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.md },
  title: { flex: 1, gap: space.xs },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: space.xs },
  notes: { gap: space.sm },
  lines: { gap: space.xs },
  editor: { gap: space.lg },
  /** The row lines up along its upper edge, so that a message below the input leaves the buttons where they are. Its label stands above the row. */
  stepper: { alignItems: 'flex-start' },
  /** The round buttons are not as tall as the input. This puts them level with its middle. */
  steps: { gap: space.sm, marginTop: (CONTROL - TOUCH) / 2 },
  grow: { flex: 1 },
  field: { gap: space.sm },
  /** Every label has room on one line, so the inputs of a row are level, and stay so when there is a message below one of them. */
  values: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: space.md },
  /** More than a third of the row each, so a wide screen shows two side by side and never three with one left over. */
  value: { flexGrow: 1, flexShrink: 1, minWidth: '34%' },
});
