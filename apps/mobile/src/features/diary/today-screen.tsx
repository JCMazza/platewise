import { addDays, itemNutrients, MEAL_SLOTS, mealsTotal, sumNutrients, totalKcal, type MealSlot } from '@platewise/core';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { DiaryMeal } from '@/data/meal-repository';
import { useDayMeals, useRecentMeals, useSettings } from '@/data/queries';
import { hasUnsavedWork } from '@/features/draft/draft-store';
import { useReplaceDraft } from '@/features/draft/use-replace-draft';
import { SLOT_LABEL } from '@/features/draft/slots';
import { useDraft, useServices } from '@/services/app-services';
import { Button, IconButton } from '@/ui/controls';
import { formatDay, formatKcal } from '@/ui/format';
import { Icon } from '@/ui/icon';
import { Card, ListRow, Notice, Row, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { radius, space, useColors } from '@/ui/theme';
import { NutritionSummary } from './nutrition-summary';
import { useToday } from './use-today';

export function TodayScreen() {
  const router = useRouter();
  const { draft } = useServices();
  const replaceDraft = useReplaceDraft();
  const { target, hideNumbers } = useSettings();
  /** `undefined` follows the calendar. */
  const [pickedDay, setPickedDay] = useState<string>();
  const today = useToday();
  const day = pickedDay ?? today;
  const { data: meals = [], isSuccess } = useDayMeals(day);
  const hasUnfinished = useDraft(hasUnsavedWork);

  const moveTo = (next: string) => setPickedDay(next === today ? undefined : next);
  const startLogging = () =>
    replaceDraft(() => {
      draft.getState().startNew(day);
      router.push('/add');
    });

  return (
    <Screen inTabs footer={<Button label="Log food" icon="add" onPress={startLogging} />}>
      <Row style={styles.header}>
        <IconButton icon="back" label="Previous day" onPress={() => moveTo(addDays(day, -1))} />
        <AppText variant="title" style={styles.headerTitle}>
          {formatDay(day, today)}
        </AppText>
        <IconButton icon="forward" label="Next day" disabled={day >= today} onPress={() => moveTo(addDays(day, 1))} />
      </Row>

      {hasUnfinished ? (
        <Notice>
          <ListRow
            title="Unfinished meal"
            detail="Not saved yet. Tap to continue."
            trailing={<Icon name="forward" />}
            onPress={() => router.push('/review')}
          />
        </Notice>
      ) : null}

      {hideNumbers ? null : (
        <Card>
          <NutritionSummary total={mealsTotal(meals)} target={target} />
          {target ? null : <Button variant="plain" label="Set a daily target (optional)" onPress={() => router.push('/target')} />}
        </Card>
      )}

      {isSuccess && meals.length === 0 ? <EmptyDay isToday={day === today} day={day} /> : null}
      {MEAL_SLOTS.map((slot) => {
        const inSlot = meals.filter((meal) => meal.slot === slot);
        return inSlot.length > 0 ? <SlotSection key={slot} slot={slot} meals={inSlot} /> : null;
      })}
    </Screen>
  );
}

function SlotSection({ slot, meals }: { slot: MealSlot; meals: DiaryMeal[] }) {
  const { hideNumbers } = useSettings();
  return (
    <View style={styles.section}>
      <Row style={styles.sectionHeader}>
        <AppText variant="heading">{SLOT_LABEL[slot]}</AppText>
        {hideNumbers ? null : <AppText color="textMuted">{formatKcal(mealsTotal(meals).kcal)}</AppText>}
      </Row>
      <Card style={styles.mealList}>
        {meals.map((meal) => (
          <MealRow key={meal.id} meal={meal} />
        ))}
      </Card>
    </View>
  );
}

function MealRow({ meal }: { meal: DiaryMeal }) {
  const router = useRouter();
  const colors = useColors();
  const { draft, media } = useServices();
  const replaceDraft = useReplaceDraft();
  const { hideNumbers } = useSettings();
  const kcal = formatKcal(sumNutrients(meal.items.map(itemNutrients)).kcal);
  const count = `${meal.items.length} ${meal.items.length === 1 ? 'item' : 'items'}`;
  const isEstimate = totalKcal(meal.items).high > totalKcal(meal.items).low;
  return (
    <ListRow
      title={meal.title}
      detail={hideNumbers ? count : `${isEstimate ? 'about ' : ''}${kcal} · ${count}`}
      accessibilityHint="Opens the meal for editing"
      leading={
        meal.photo ? (
          <Image source={{ uri: media.photoUri(meal.photo) }} style={styles.thumbnail} contentFit="cover" />
        ) : (
          <View style={[styles.thumbnail, styles.placeholder, { backgroundColor: colors.sunken }]}>
            <Icon name={meal.origin === 'barcode' ? 'barcode' : meal.origin === 'text' ? 'describe' : 'manual'} color="textMuted" />
          </View>
        )
      }
      trailing={<Icon name="forward" color="textMuted" size={18} />}
      onPress={() =>
        replaceDraft(() => {
          draft.getState().edit(meal);
          router.push('/review');
        })
      }
    />
  );
}

function EmptyDay({ isToday, day }: { isToday: boolean; day: string }) {
  const router = useRouter();
  const { draft } = useServices();
  const replaceDraft = useReplaceDraft();
  const { data: recent = [] } = useRecentMeals(3);
  return (
    <Card>
      <AppText variant="heading">{isToday ? 'Nothing logged yet' : 'Nothing logged this day'}</AppText>
      <AppText color="textMuted">
        {recent.length > 0
          ? 'Log something you had before, or add something new.'
          : 'Take a photo, import a screenshot or short video, scan a barcode, or simply type what you had.'}
      </AppText>
      {recent.map((meal) => (
        <ListRow
          key={meal.id}
          title={meal.title}
          detail="Log again"
          trailing={<Icon name="add" color="primary" />}
          onPress={() =>
            replaceDraft(() => {
              draft.getState().repeat(meal, day);
              router.push('/review');
            })
          }
        />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { justifyContent: 'space-between' },
  headerTitle: { textAlign: 'center', flex: 1 },
  section: { gap: space.sm },
  sectionHeader: { justifyContent: 'space-between' },
  mealList: { gap: 0, paddingVertical: space.sm },
  thumbnail: { width: 52, height: 52, borderRadius: radius.sm },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
});
