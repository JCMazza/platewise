import { defaultPortion, exactly, readableName, type CatalogFood } from '@platewise/core';
import { useRouter } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import { useRecentMeals, useSettings } from '@/data/queries';
import { hasAiConsent } from '@/data/settings-repository';
import { useServices } from '@/services/app-services';
import { Button, Field } from '@/ui/controls';
import { formatCount, formatGrams, formatKcal } from '@/ui/format';
import { Icon } from '@/ui/icon';
import { EmptyState, ListCard, ListRow, Screen, Section } from '@/ui/layout';
import { space } from '@/ui/theme';
import { LogAgainRow } from './log-again-row';

/** How long the typing has to pause before a screen reader is told what was found. Any sooner and it would talk over the keys. */
const PAUSE_MS = 700;
/** The size of the food list that comes with the app, in round numbers. Named, so that nobody takes it for every food there is. */
const FOODS_KNOWN = 2100;

/** Says what one tap adds. */
function describeDefault(food: CatalogFood, hideNumbers: boolean): string {
  const { label, grams } = defaultPortion(food);
  const weight = formatGrams(grams);
  // The label of some portions is their weight, which is then not said twice.
  const amount = label === `${grams} g` ? weight : `${label} (${weight})`;
  return hideNumbers ? amount : `${amount} · ${formatKcal((food.per100g.kcal * grams) / 100)}`;
}

/** What is on the screen for a search, in one sentence for a screen reader. */
function describeResults(query: string, meals: number, foods: number): string {
  const found: string[] = [];
  if (meals > 0) found.push(`${formatCount(meals, 'meal')} you had before`);
  if (foods > 0) found.push(formatCount(foods, 'food'));
  return found.length > 0 ? `Found ${found.join(' and ')}` : `No match for ${query}`;
}

export function SearchScreen() {
  const router = useRouter();
  const { catalog, draft, newId } = useServices();
  const settings = useSettings();
  const isAiAllowed = hasAiConsent(settings);
  const [query, setQuery] = useState('');
  const settledQuery = useDeferredValue(query.trim());
  const foods = useMemo(() => catalog.search(settledQuery, 30), [catalog, settledQuery]);
  const { data: recent = [], isSuccess, isPending, isPlaceholderData } = useRecentMeals(5, settledQuery);
  // Only once the diary has answered: otherwise the hint would flash before the meals of someone who has some.
  const isBlank = isSuccess && !settledQuery && recent.length === 0;
  // Until the diary has answered for these words, the earlier meals on the screen are still those of the words before.
  const isAnswered = !isPending && !isPlaceholderData;
  /** A slow phone takes a moment to leave the screen, and a second tap must not add the same again. */
  const handled = useRef(false);

  // The results come up below the field while the focus stays in it, so a screen reader says nothing about them by itself.
  useEffect(() => {
    // Nothing to say about an empty field, nor before the screen shows what belongs to the words in it.
    if (!settledQuery || query.trim() !== settledQuery || !isAnswered) return;
    const timer = setTimeout(() => AccessibilityInfo.announceForAccessibility(describeResults(settledQuery, recent.length, foods.length)), PAUSE_MS);
    // Every key starts the pause again.
    return () => clearTimeout(timer);
  }, [query, settledQuery, isAnswered, recent.length, foods.length]);

  const addFood = (food: CatalogFood) => {
    if (handled.current) return;
    handled.current = true;
    draft.getState().addItem(
      {
        id: newId(),
        name: readableName(food.name),
        grams: exactly(defaultPortion(food).grams),
        per100g: food.per100g,
        source: { kind: 'usda', fdcId: food.fdcId, name: food.name },
        confidence: 'high',
        portions: food.portions,
      },
      'search',
    );
    router.dismissTo('/review');
  };

  return (
    <Screen>
      <Field
        label="Search foods"
        labelHidden
        leading="search"
        placeholder="Banana, fried egg"
        hint={isBlank ? `Works offline. A starter set of about ${formatCount(FOODS_KNOWN, 'food')}.` : undefined}
        value={query}
        onChangeText={setQuery}
        autoFocus
        autoCorrect={false}
        returnKeyType="search"
        onClear={() => setQuery('')}
      />
      {recent.length > 0 ? (
        <Section title="You had before">
          <ListCard>
            {recent.map((meal) => (
              <LogAgainRow key={meal.id} meal={meal} />
            ))}
          </ListCard>
        </Section>
      ) : null}
      {foods.length > 0 ? (
        <Section title="Foods">
          <ListCard>
            {foods.map((food) => (
              <ListRow
                key={food.fdcId}
                title={readableName(food.name)}
                detail={describeDefault(food, settings.hideNumbers)}
                trailing={<Icon name="add" color="primary" />}
                accessibilityHint="Adds it to your meal"
                onPress={() => addFood(food)}
              />
            ))}
          </ListCard>
        </Section>
      ) : null}
      {settledQuery && foods.length === 0 ? (
        // The words are taken along, so nobody types them twice. AI is offered only to those who have allowed it: the search is there for the others too.
        <EmptyState
          icon="search"
          title={`No match for “${settledQuery}”`}
          text={isAiAllowed ? 'Try a simpler word, describe it, or enter it yourself.' : 'Try a simpler word, or enter it yourself.'}>
          <View style={styles.ways}>
            {isAiAllowed ? (
              <Button variant="secondary" label="Describe it" onPress={() => router.navigate({ pathname: '/describe', params: { text: settledQuery } })} />
            ) : null}
            <Button variant="secondary" label="Enter it yourself" onPress={() => router.navigate({ pathname: '/quick-add', params: { name: settledQuery } })} />
          </View>
        </EmptyState>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Both as wide as the wider one.
  ways: { gap: space.md },
});
