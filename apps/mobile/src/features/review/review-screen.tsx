import { addDays, exactly, isExact, MEAL_SLOTS, totalKcal, totalNutrients, withGrams, type Day, type FoodItem, type MealOrigin } from '@platewise/core';
import { Image } from 'expo-image';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { AccessibilityInfo, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import type { DiaryMeal } from '@/data/meal-repository';
import { useDeleteMeal, useRefreshMeals, useSettings } from '@/data/queries';
import { useDiaryDay } from '@/features/diary/diary-day';
import { NutritionSummary } from '@/features/diary/nutrition-summary';
import { useToday } from '@/features/diary/use-today';
import { draftTitle, hasUnsavedWork, isBlank, MAX_TITLE_LENGTH, renewBlank, type Draft, type DraftState } from '@/features/draft/draft-store';
import { SLOT_LABEL } from '@/features/draft/slots';
import { useDraft, useServices } from '@/services/app-services';
import { Button, Chip, ChipRow, Choice, Field, FieldProblems, IconButton } from '@/ui/controls';
import { useDialog } from '@/ui/dialog';
import { formatCount, formatDay } from '@/ui/format';
import { haptic } from '@/ui/haptics';
import { Card, EmptyState, Notice, Row, Screen, Section } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { radius, space, useColors } from '@/ui/theme';
import { DraftStatus } from './draft-status';
import { FixIt, useSendCorrection } from './fix-it';
import { ItemCard } from './item-card';

const SLOTS = MEAL_SLOTS.map((value) => ({ value, label: SLOT_LABEL[value] }));
const SAVE_FAILED = 'The meal could not be saved. Please try again.';
const PICTURE_HEIGHT = 220;

/** Every way of logging ends here: nothing enters the diary before the user has seen it. */
export function ReviewScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const colors = useColors();
  const { draft: store, media } = useServices();
  const { shown, isDone } = useShownMeal();
  const { draft, busy, leaving, saveFailed, error, correction } = shown;
  const { mealId, photo } = draft;
  const isBusy = busy !== undefined;
  // A correction rewrites the whole list, so the list is locked meanwhile.
  const isLocked = busy === 'revising';
  // Nothing can be added while the meal is being deleted either. It would be gone with the meal.
  const takesFoods = !isLocked && leaving !== 'deleting';
  const { hideNumbers } = useSettings();
  const { pickDay } = useDiaryDay();
  const showDialog = useDialog();
  const refreshMeals = useRefreshMeals();
  const deleteMeal = useDeleteMeal();
  const sendCorrection = useSendCorrection();
  const scroll = useRef<ScrollViewInstance>(null);
  /** Where in the diary the meal is since it was saved here. */
  const savedDay = useRef<Day>(undefined);
  const hasItems = draft.items.length > 0;
  /** How many fields ask for another number. Until they have one, the meal is not what was typed. */
  const [problems, setProblems] = useState(0);
  const picture = draft.previewUri ?? (photo ? media.photoUri(photo) : undefined);

  // With its meal gone, this screen has nothing left to do. Somebody who has opened another one by then is left alone there,
  // and ends in the diary when they come back to this one.
  useEffect(() => {
    if (!isDone || !isFocused) return;
    // A frame later, because a tap may just have opened another screen: “Log food”, while this one was still sliding in over it.
    const frame = requestAnimationFrame(() => {
      // The next meal is on the day of the last one until this. The diary starts each with a day of its own, but a link into the app does not.
      renewBlank(store);
      // On any other day the meal would seem lost.
      if (savedDay.current) pickDay(savedDay.current);
      router.dismissTo('/');
    });
    return () => cancelAnimationFrame(frame);
  }, [isDone, isFocused, pickDay, router, store]);

  // What becomes of a picture, a text or a correction is told at the top of this long screen, and asked for near its end.
  // Each on its own: the end of a wait that brings no error is no reason to move the page.
  useEffect(() => {
    if (busy) scrollToTop(scroll);
  }, [busy]);
  useEffect(() => {
    if (error) scrollToTop(scroll);
  }, [error]);

  const saveIt = () => {
    const onSaved = async (meal: DiaryMeal) => {
      haptic.success();
      savedDay.current = meal.day;
      // Before the store lets go of the meal, so that the meal is in the diary when that comes into view.
      await refreshMeals(meal.day);
    };
    store.getState().save(onSaved).then(
      () => {
        // For somebody who was back in the diary before this was over. The screen is no longer there to do it when it leaves.
        if (!router.canDismiss()) renewBlank(store);
      },
      // The notice appears above the button without a sound, so a screen reader is told.
      () => AccessibilityInfo.announceForAccessibility(SAVE_FAILED),
    );
  };
  const saveOrAsk = () => {
    if (!correction.trim()) return saveIt();
    showDialog({
      title: 'Apply your correction first?',
      message: 'What you typed under “Something not right?” is not in the meal yet.',
      actions: [
        { label: 'Fix it first', onPress: sendCorrection },
        { label: 'Save without it', role: 'alternative', onPress: saveIt },
        { label: 'Cancel', role: 'cancel' },
      ],
    });
  };
  const deleteIt = (id: string) => {
    // Told wherever the user is by then: in a large diary a delete takes long enough to leave the screen.
    deleteMeal(photo ? { id, photo } : { id }).catch(() => showDialog({ title: 'Not everything was deleted', message: 'Please try again.' }));
  };
  // Also drops the answer of an analysis that is still on its way.
  const discardIt = () => store.getState().startNew();

  return (
    <Screen
      scrollRef={scroll}
      footer={
        <>
          {/* Next to the button that was pressed: the top of this long screen is often out of sight by then. */}
          {saveFailed ? (
            <Notice tone="danger" icon="warning">
              <AppText variant="label">{SAVE_FAILED}</AppText>
            </Notice>
          ) : null}
          <Button
            label={mealId ? 'Save changes' : 'Add to diary'}
            icon="check"
            disabled={!hasItems || isBusy || leaving === 'deleting' || problems > 0}
            busy={leaving === 'saving'}
            onPress={saveOrAsk}
          />
        </>
      }>
      {/* Its place is there from the start, so that a picture that is still being made ready does not push the page down. */}
      {picture || shown.awaitsPicture ? (
        <Image
          source={picture ? { uri: picture } : undefined}
          style={[styles.picture, { backgroundColor: colors.sunken, borderColor: colors.border }]}
          contentFit="cover"
          transition={200}
          accessible={picture !== undefined}
          accessibilityRole="image"
          accessibilityLabel={picture && 'Your picture'}
        />
      ) : null}
      <DraftStatus state={shown} />

      {hasItems ? (
        <>
          {hideNumbers ? null : (
            <Card>
              <NutritionSummary total={totalNutrients(draft.items)} range={totalKcal(draft.items)} />
            </Card>
          )}
          <FieldProblems value={setProblems}>
            <Foods items={draft.items} isLocked={isLocked} takesFoods={takesFoods} />
          </FieldProblems>
          <Section title="Adjust">
            <View style={styles.stack}>
              {picture || HIDES_OIL.has(draft.origin) ? <CookingOil items={draft.items} isLocked={isLocked} hasPicture={picture !== undefined} /> : null}
              <FixIt state={shown} />
            </View>
          </Section>
        </>
      ) : isBusy ? null : (
        <EmptyState
          icon="diary"
          title={mealId ? 'No food left' : 'No food here yet'}
          text={
            mealId
              ? 'Add what you had, or delete the meal below. Until then your diary keeps it as it was.'
              : 'Add what you had, then check it here before it goes into your diary.'
          }>
          <Button variant="secondary" label="Add food" icon="add" disabled={!takesFoods} onPress={() => router.navigate('/add')} />
        </EmptyState>
      )}

      <Details draft={draft} />
      {/* While the meal is being deleted nothing of it counts as unsaved, but the page is not to move for that. */}
      {hasUnsavedWork({ ...shown, leaving: undefined }) ? <Discard isSaved={mealId !== undefined} disabled={leaving !== undefined} onConfirm={discardIt} /> : null}
      {mealId ? <DeleteMeal isDeleting={leaving === 'deleting'} disabled={leaving === 'saving'} onConfirm={() => deleteIt(mealId)} /> : null}
    </Screen>
  );
}

function scrollToTop(scroll: RefObject<ScrollViewInstance | null>) {
  void AccessibilityInfo.isReduceMotionEnabled().then((reduceMotion) => scroll.current?.scrollTo({ y: 0, animated: !reduceMotion }));
}

/**
 * What the screen and its parts show: the meal that is being put together. The store lets go of it once it is saved,
 * deleted or discarded: `isDone`. The screen takes a moment longer to slide away, and empty for that moment it would look
 * as if the meal had been lost. So it stays as it was last, unless the store has turned to another meal that it can show.
 */
function useShownMeal(): { shown: DraftState; isDone: boolean } {
  const current = useDraft((state) => state);
  const [last, setLast] = useState(current);
  const isDone = isBlank(current) && !isBlank(last) && current.generation !== last.generation;
  if (!isDone && current !== last) setLast(current);
  return { shown: isDone ? last : current, isDone };
}

function Foods({ items, isLocked, takesFoods }: { items: FoodItem[]; isLocked: boolean; takesFoods: boolean }) {
  const router = useRouter();
  return (
    <Section
      title="Foods"
      trailing={
        <AppText variant="value" color="textMuted">
          {formatCount(items.length, 'item')}
        </AppText>
      }>
      <View style={styles.stack}>
        {items.map((item) => (
          <ItemCard key={item.id} item={item} isLocked={isLocked} />
        ))}
        <Button variant="secondary" icon="add" label="Add another food" disabled={!takesFoods} onPress={() => router.navigate('/add')} />
      </View>
    </Section>
  );
}

/** Ways of logging a dish as it was seen or told. A food that was picked or typed in by itself has its oil in it, or none. */
const HIDES_OIL: ReadonlySet<MealOrigin> = new Set(['photo', 'screenshot', 'video', 'text']);
const OIL = 'Cooking oil';
const OIL_AMOUNTS = [
  { label: 'A little (5\u00a0g)', grams: 5 },
  { label: 'Some (10\u00a0g)', grams: 10 },
  { label: 'A lot (20\u00a0g)', grams: 20 },
] as const;

/**
 * Cooking oil rarely shows in a picture, and a meal that has one is told so. It becomes an ordinary food of the meal,
 * so it stays visible and editable. The question then shows its answer, which can be changed and taken back here too.
 */
function CookingOil({ items, isLocked, hasPicture }: { items: FoodItem[]; isLocked: boolean; hasPicture: boolean }) {
  const { draft, catalog, newId } = useServices();
  const { addItem, updateItem, removeItem } = draft.getState();
  const [oil] = catalog.search('olive oil', 1);
  if (!oil) return null;
  const added = items.find(({ name, source }) => name === OIL && source.kind === 'usda' && source.fdcId === oil.fdcId);
  const chosen = added && isExact(added.grams) ? OIL_AMOUNTS.find(({ grams }) => grams === added.grams.likely) : undefined;
  const question = hasPicture ? 'It hardly shows in a picture. Add it if it is not listed above.' : 'Add it if it is not listed above.';
  const choose = (grams: number) => {
    if (!added) {
      const { fdcId, name, per100g, portions } = oil;
      const item = { id: newId(), name: OIL, grams: exactly(grams), per100g, source: { kind: 'usda', fdcId, name }, confidence: 'high', portions } as const;
      // The oil belongs to the dish that is there. A picture of the next one that could not be sent still waits for another try.
      addItem(item, 'manual', { keepsRetry: true });
    } else if (grams === chosen?.grams) {
      removeItem(added.id);
    } else {
      updateItem(withGrams(added, grams));
    }
  };
  return (
    <Card>
      <View style={styles.lines}>
        <AppText variant="label">Cooked with oil?</AppText>
        <AppText variant="small" color="textMuted">
          {!added ? question : chosen ? 'Added to the foods above. Tap the amount again to take it out.' : 'Added to the foods above.'}
        </AppText>
      </View>
      <ChipRow label={OIL}>
        {OIL_AMOUNTS.map((amount) => (
          <Chip key={amount.grams} label={amount.label} selected={amount === chosen} disabled={isLocked} onPress={() => choose(amount.grams)} />
        ))}
      </ChipRow>
    </Card>
  );
}

/** What the meal is called and where in the diary it goes. */
function Details({ draft }: { draft: Draft }) {
  const { draft: store } = useServices();
  const { setTitle, setSlot } = store.getState();
  return (
    <Section title="Details">
      <Card style={styles.form}>
        <Field
          label="Meal name"
          value={draft.title ?? ''}
          placeholder={draftTitle(draft)}
          onChangeText={setTitle}
          maxLength={MAX_TITLE_LENGTH}
          grows
          returnKeyType="done"
        />
        <Choice label="Meal" options={SLOTS} value={draft.slot} onChange={setSlot} />
        <DayPicker day={draft.day} />
      </Card>
    </Section>
  );
}

function DayPicker({ day }: { day: Day }) {
  const { draft } = useServices();
  const today = useToday();
  const { setDay } = draft.getState();
  const moveTo = (next: Day) => {
    setDay(next);
    // Android reads the day by itself when it changes: it is a live region. An iPhone has to be told.
    if (process.env.EXPO_OS === 'ios') AccessibilityInfo.announceForAccessibility(formatDay(next, today));
  };
  return (
    <View style={styles.field}>
      <AppText variant="label">Day</AppText>
      <Row>
        <IconButton variant="tonal" icon="back" label="A day earlier" onPress={() => moveTo(addDays(day, -1))} />
        <AppText variant="label" accessibilityLiveRegion="polite" style={styles.day}>
          {formatDay(day, today)}
        </AppText>
        <IconButton variant="tonal" icon="forward" label="A day later" disabled={day >= today} onPress={() => moveTo(addDays(day, 1))} />
      </Row>
    </View>
  );
}

interface RemovalProps {
  disabled: boolean;
  /** Called when the question was answered with a yes. */
  onConfirm: () => void;
}

function DeleteMeal({ isDeleting, disabled, onConfirm }: RemovalProps & { isDeleting: boolean }) {
  const showDialog = useDialog();
  const confirm = () =>
    showDialog({
      title: 'Delete this meal?',
      message: 'This cannot be undone.',
      actions: [
        { label: 'Delete', role: 'destructive', onPress: onConfirm },
        { label: 'Cancel', role: 'cancel' },
      ],
    });
  return <Button variant="danger" icon="trash" label="Delete meal" disabled={disabled} busy={isDeleting} onPress={confirm} />;
}

/**
 * The way out for what is not in the diary yet: a new meal, or the changes of a saved one. Until it is dropped, the diary
 * keeps offering to continue it. It is closed while the meal is being saved: that would end in the diary all the same.
 */
function Discard({ isSaved, disabled, onConfirm }: RemovalProps & { isSaved: boolean }) {
  const showDialog = useDialog();
  const confirm = () =>
    showDialog(
      isSaved
        ? {
            title: 'Discard your changes?',
            message: 'Your diary keeps the meal as it was saved.',
            actions: [
              { label: 'Discard', role: 'destructive', onPress: onConfirm },
              { label: 'Keep them', role: 'cancel' },
            ],
          }
        : {
            title: 'Discard this meal?',
            message: 'It is not in your diary yet.',
            actions: [
              { label: 'Discard', role: 'destructive', onPress: onConfirm },
              { label: 'Keep', role: 'cancel' },
            ],
          },
    );
  return isSaved ? (
    <Button variant="plain" label="Discard changes" disabled={disabled} onPress={confirm} />
  ) : (
    <Button variant="danger" icon="trash" label="Discard meal" disabled={disabled} onPress={confirm} />
  );
}

const styles = StyleSheet.create({
  picture: { height: PICTURE_HEIGHT, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  /** The cards of a section stand a little further apart than its title and the first card. */
  stack: { gap: space.md },
  form: { gap: space.lg },
  field: { gap: space.sm },
  lines: { gap: space.xs },
  day: { flex: 1, textAlign: 'center' },
});
