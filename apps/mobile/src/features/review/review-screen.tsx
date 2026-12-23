import { addDays, exactly, MEAL_SLOTS, toDay, totalKcal, totalNutrients } from '@platewise/core';
import { useMutation } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';
import { useDeleteMeal, useRefreshMeals, useSettings } from '@/data/queries';
import { NutritionSummary } from '@/features/diary/nutrition-summary';
import { draftTitle, MAX_TITLE_LENGTH } from '@/features/draft/draft-store';
import { SLOT_LABEL } from '@/features/draft/slots';
import { useDraft, useServices } from '@/services/app-services';
import { Button, Chip, ChipRow, Choice, Field, IconButton } from '@/ui/controls';
import { formatDay } from '@/ui/format';
import { Card, Notice, Row, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { radius, space } from '@/ui/theme';
import { DraftStatus, FixIt } from './draft-status';
import { ItemCard } from './item-card';

const SLOTS = MEAL_SLOTS.map((value) => ({ value, label: SLOT_LABEL[value] }));

/** Every way of logging ends here: nothing enters the diary before the user has seen it. */
export function ReviewScreen() {
  const router = useRouter();
  const { draft: store, media } = useServices();
  const draft = useDraft((state) => state.draft);
  const busy = useDraft((state) => state.busy);
  const isBusy = busy !== undefined;
  // A correction rewrites the whole list, so the list is locked meanwhile.
  const isLocked = busy === 'revising';
  const { hideNumbers } = useSettings();
  const refreshMeals = useRefreshMeals();
  const { setTitle, setSlot } = store.getState();
  const hasItems = draft.items.length > 0;
  const picture = draft.previewUri ?? (draft.photo ? media.photoUri(draft.photo) : undefined);

  const save = useMutation({
    mutationFn: () => store.getState().save(),
    onSuccess: (meal) => {
      if (!meal) return;
      void refreshMeals();
      router.dismissTo('/');
    },
  });

  return (
    <Screen
      footer={
        <Button
          label={draft.mealId ? 'Save changes' : 'Add to diary'}
          icon="check"
          disabled={!hasItems || isBusy}
          busy={save.isPending}
          onPress={() => save.mutate()}
        />
      }>
      {picture ? <Image source={{ uri: picture }} style={styles.picture} contentFit="cover" accessibilityLabel="Your picture" /> : null}
      <DraftStatus />
      {save.isError ? (
        <Notice>
          <AppText variant="label">The meal could not be saved. Please try again.</AppText>
        </Notice>
      ) : null}

      {hasItems ? (
        <>
          {hideNumbers ? null : (
            <Card>
              <NutritionSummary total={totalNutrients(draft.items)} range={totalKcal(draft.items)} />
            </Card>
          )}
          <View style={styles.items}>
            {draft.items.map((item) => (
              <ItemCard key={item.id} item={item} isLocked={isLocked} />
            ))}
          </View>
          <Button variant="secondary" icon="add" label="Add another food" disabled={isLocked} onPress={() => router.push('/add')} />
          <CookingFat isLocked={isLocked} />
          <FixIt />
        </>
      ) : isBusy ? null : (
        <Card>
          <AppText variant="heading">No food here yet</AppText>
          <Button variant="secondary" label="Add food" icon="add" onPress={() => router.push('/add')} />
        </Card>
      )}

      <Card>
        <Field label="Meal name" value={draft.title ?? ''} placeholder={draftTitle(draft)} onChangeText={setTitle} maxLength={MAX_TITLE_LENGTH} />
        <Choice label="Meal" options={SLOTS} value={draft.slot} onChange={setSlot} />
        <DayPicker />
      </Card>
      {draft.mealId ? <DeleteMeal id={draft.mealId} photo={draft.photo} /> : null}
    </Screen>
  );
}

function DayPicker() {
  const { draft } = useServices();
  const day = useDraft((state) => state.draft.day);
  const today = toDay(new Date());
  const { setDay } = draft.getState();
  return (
    <Row>
      <IconButton icon="back" label="A day earlier" onPress={() => setDay(addDays(day, -1))} />
      <AppText variant="label" style={styles.day}>
        {formatDay(day, today)}
      </AppText>
      <IconButton icon="forward" label="A day later" disabled={day >= today} onPress={() => setDay(addDays(day, 1))} />
    </Row>
  );
}

const FAT_AMOUNTS = [
  { label: 'A little (5 g)', grams: 5 },
  { label: 'Some (10 g)', grams: 10 },
  { label: 'A lot (20 g)', grams: 20 },
] as const;

/** Cooking fat rarely shows in a picture. It is added as an ordinary item, so it stays visible and editable. */
function CookingFat({ isLocked }: { isLocked: boolean }) {
  const { draft, catalog, newId } = useServices();
  const [oil] = catalog.search('olive oil', 1);
  if (!oil) return null;
  const add = (grams: number) =>
    draft.getState().addItem(
      {
        id: newId(),
        name: 'Cooking oil',
        grams: exactly(grams),
        per100g: oil.per100g,
        source: { kind: 'usda', fdcId: oil.fdcId, name: oil.name },
        confidence: 'high',
        portions: oil.portions,
      },
      'manual',
    );
  return (
    <Card>
      <AppText variant="label">Cooked with oil or butter?</AppText>
      <AppText variant="small" color="textMuted">
        It hardly shows in a picture. Add it if it is not listed above.
      </AppText>
      <ChipRow label="Cooking oil">
        {FAT_AMOUNTS.map(({ label, grams }) => (
          <Chip key={grams} label={label} disabled={isLocked} onPress={() => add(grams)} />
        ))}
      </ChipRow>
    </Card>
  );
}

function DeleteMeal({ id, photo }: { id: string; photo: string | undefined }) {
  const router = useRouter();
  const { draft } = useServices();
  const deleteMeal = useDeleteMeal();
  const confirm = () =>
    Alert.alert('Delete this meal?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          deleteMeal.mutate(photo ? { id, photo } : { id }, {
            onSuccess: () => {
              draft.getState().startNew();
              router.dismissTo('/');
            },
          }),
      },
    ]);
  return <Button variant="danger" label="Delete meal" busy={deleteMeal.isPending} onPress={confirm} />;
}

const styles = StyleSheet.create({
  picture: { height: 200, borderRadius: radius.md },
  items: { gap: space.md },
  day: { flex: 1, textAlign: 'center' },
});
