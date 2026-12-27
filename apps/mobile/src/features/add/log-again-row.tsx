import { useRouter } from 'expo-router';
import { useRef } from 'react';
import type { DiaryMeal } from '@/data/meal-repository';
import { ownTitle } from '@/features/draft/draft-store';
import { useServices } from '@/services/app-services';
import { Icon } from '@/ui/icon';
import { ListRow } from '@/ui/layout';

/** A meal from the diary. One tap adds its foods to the meal that is being put together. */
export function LogAgainRow({ meal }: { meal: DiaryMeal }) {
  const router = useRouter();
  const { draft, newId } = useServices();
  /** A slow phone takes a moment to leave the screen, and a second tap must not add the foods again. */
  const handled = useRef(false);
  return (
    <ListRow
      title={meal.title}
      trailing={<Icon name="add" color="primary" />}
      accessibilityHint="Adds its foods to your meal"
      onPress={() => {
        if (handled.current) return;
        handled.current = true;
        const { draft: open, addItem, setTitle } = draft.getState();
        const title = ownTitle(meal);
        // On its own it is the same meal again, with the name it was given.
        const isWholeMeal = open.items.length === 0 && !open.mealId && open.title === undefined;
        for (const item of meal.items) addItem({ ...item, id: newId() }, meal.origin);
        if (title && isWholeMeal) setTitle(title, { isRepeated: true });
        router.dismissTo('/review');
      }}
    />
  );
}
