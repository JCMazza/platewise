import { defaultPortion, exactly, readableName, type CatalogFood } from '@platewise/core';
import { useRouter } from 'expo-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { useRecentMeals, useSettings } from '@/data/queries';
import { useServices } from '@/services/app-services';
import { Button, Field } from '@/ui/controls';
import { formatNumber } from '@/ui/format';
import { Icon } from '@/ui/icon';
import { Card, ListRow, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';

/** Says what one tap adds. */
function describeDefault(food: CatalogFood, hideNumbers: boolean): string {
  const { label, grams } = defaultPortion(food);
  const amount = label === `${grams} g` ? label : `${label} (${formatNumber(grams)} g)`;
  return hideNumbers ? amount : `${amount} · ${formatNumber((food.per100g.kcal * grams) / 100)} kcal`;
}

export function SearchScreen() {
  const router = useRouter();
  const { catalog, draft, newId } = useServices();
  const { hideNumbers } = useSettings();
  const [query, setQuery] = useState('');
  const settledQuery = useDeferredValue(query.trim());
  const foods = useMemo(() => catalog.search(settledQuery, 30), [catalog, settledQuery]);
  const { data: recent = [] } = useRecentMeals(5, settledQuery);

  const addFood = (food: CatalogFood) => {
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
  const addAgain = (meal: (typeof recent)[number]) => {
    for (const item of meal.items) draft.getState().addItem({ ...item, id: newId() }, meal.origin);
    router.dismissTo('/review');
  };

  return (
    <Screen>
      <Field label="Search foods" placeholder="Banana, fried egg, chicken breast…" value={query} onChangeText={setQuery} autoFocus autoCorrect={false} returnKeyType="search" />
      {recent.length > 0 ? (
        <Card>
          <AppText variant="heading">You had before</AppText>
          {recent.map((meal) => (
            <ListRow key={meal.id} title={meal.title} trailing={<Icon name="add" color="primary" />} onPress={() => addAgain(meal)} />
          ))}
        </Card>
      ) : null}
      {foods.length > 0 ? (
        <Card>
          <AppText variant="heading">Foods</AppText>
          {foods.map((food) => (
            <ListRow
              key={food.fdcId}
              title={readableName(food.name)}
              detail={describeDefault(food, hideNumbers)}
              trailing={<Icon name="add" color="primary" />}
              onPress={() => addFood(food)}
            />
          ))}
        </Card>
      ) : null}
      {settledQuery && foods.length === 0 ? (
        <Card>
          <AppText variant="heading">No match for “{settledQuery}”</AppText>
          <AppText color="textMuted">Try a simpler word, or enter it yourself.</AppText>
          <Button variant="secondary" label="Enter it yourself" onPress={() => router.push({ pathname: '/quick-add', params: { name: settledQuery } })} />
        </Card>
      ) : null}
    </Screen>
  );
}
