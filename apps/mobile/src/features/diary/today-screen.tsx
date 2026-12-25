import { addDays, MEAL_SLOTS, mealsTotal, totalKcal, totalNutrients, type Day, type MealSlot } from '@platewise/core';
import { Image } from 'expo-image';
import { useRouter, useScrollToTop } from 'expo-router';
import { useEffect, useRef } from 'react';
import { StyleSheet, View, type ScrollViewInstance } from 'react-native';
import type { DiaryMeal } from '@/data/meal-repository';
import { useDayMeals, useRecentMeals, useSettings } from '@/data/queries';
import { DraftRow, useAppearsUnseen } from '@/features/draft/draft-row';
import { draftTitle, hasUnsavedWork } from '@/features/draft/draft-store';
import { SLOT_LABEL } from '@/features/draft/slots';
import { useReplaceDraft } from '@/features/draft/use-replace-draft';
import { useStartLogging } from '@/features/draft/use-start-logging';
import { useDraft, useServices } from '@/services/app-services';
import { Button, IconButton } from '@/ui/controls';
import { formatCount, formatKcal } from '@/ui/format';
import { Icon } from '@/ui/icon';
import { Card, EmptyState, IconTile, ListCard, ListRow, Screen, Section } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { radius, space, TOUCH } from '@/ui/theme';
import { useSideBySide } from '@/ui/use-side-by-side';
import { DayHero } from './day-hero';
import { dayHeading, useDiaryDay } from './diary-day';
import { MacroRow } from './nutrition-summary';
import { useToday } from './use-today';
import { WeekStrip } from './week-strip';

const THUMBNAIL = 56;
/** How many earlier meals a day without meals offers to log again. */
const LOG_AGAIN = 3;

export function TodayScreen() {
  const router = useRouter();
  const { target, hideNumbers } = useSettings();
  const { pickedDay, pickDay, stepTo } = useDiaryDay();
  const today = useToday();
  const day = pickedDay ?? today;
  const { data: meals = [], isSuccess } = useDayMeals(day);
  // Only a day without meals shows them. They are read ahead on every day, so that they are there when such a day comes up.
  const { data: recent = [], isPending: isReadingRecent } = useRecentMeals();
  const total = mealsTotal(meals);
  const heading = dayHeading(day, today);
  const sideBySide = useSideBySide();

  const scroll = useRef<ScrollViewInstance>(null);
  useScrollToTop(scroll);
  // Another day comes up from its top, which says what day it is. Trends and the check screen change the day too,
  // and then the diary may still be scrolled down to where somebody left the day before.
  const shownDay = useRef(day);
  useEffect(() => {
    if (shownDay.current === day) return;
    shownDay.current = day;
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [day]);

  return (
    <Screen inTabs scrollRef={scroll}>
      {/* With large text the heading has a line of its own above the buttons. Beside them it would shrink instead of grow. */}
      <View style={[styles.header, !sideBySide && styles.headerStacked]}>
        <View style={sideBySide ? styles.title : styles.titleStacked}>
          <AppText variant="title" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {heading.title}
          </AppText>
          <AppText color="textMuted" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {heading.date}
          </AppText>
        </View>
        {day === today ? null : (
          <View style={styles.backToToday}>
            <Button size="small" variant="secondary" label="Today" onPress={() => stepTo(today)} />
          </View>
        )}
        <IconButton variant="tonal" icon="back" label="Previous day" onPress={() => stepTo(addDays(day, -1))} />
        <IconButton variant="tonal" icon="forward" label="Next day" disabled={day >= today} onPress={() => stepTo(addDays(day, 1))} />
      </View>

      <WeekStrip day={day} today={today} onPick={pickDay} />

      <UnfinishedMeal />

      {hideNumbers ? null : (
        <>
          <DayHero total={total} target={target} mealCount={meals.length} onSetTarget={() => router.navigate('/target')} />
          {meals.length > 0 ? (
            <Card>
              <MacroRow total={total} target={target} />
            </Card>
          ) : null}
        </>
      )}

      {/* Until the earlier meals are known, the card could only guess what to say, and would then change its words. */}
      {isSuccess && meals.length === 0 && !isReadingRecent ? <EmptyDay isToday={day === today} day={day} recent={recent.slice(0, LOG_AGAIN)} /> : null}
      {MEAL_SLOTS.map((slot) => {
        const inSlot = meals.filter((meal) => meal.slot === slot);
        return inSlot.length > 0 ? <SlotSection key={slot} slot={slot} meals={inSlot} /> : null;
      })}
    </Screen>
  );
}

/** Offers to go on with a meal that was started and not saved, or with one of the diary that was changed. */
function UnfinishedMeal() {
  // One that is on its way into the diary or out of it is not offered. If that fails it is, at once, so it counts all along.
  const isUnfinished = useDraft((state) => hasUnsavedWork({ ...state, leaving: undefined }));
  const isLeaving = useDraft(({ leaving }) => leaving !== undefined);
  const isThere = useAppearsUnseen(isUnfinished, { inTabs: true });
  const savedMeal = useDraft(({ draft }) => (draft.mealId ? draftTitle(draft) : undefined));
  if (!isThere || isLeaving) return null;
  if (savedMeal === undefined) return <DraftRow title="Unfinished meal" detail="Not saved yet. Tap to continue." />;
  return <DraftRow title="Unsaved changes" detail={`Tap to go on with “${savedMeal}”.`} lines={2} />;
}

function SlotSection({ slot, meals }: { slot: MealSlot; meals: DiaryMeal[] }) {
  const { hideNumbers } = useSettings();
  return (
    <Section
      title={SLOT_LABEL[slot]}
      trailing={
        hideNumbers ? null : (
          <AppText variant="value" color="textMuted">
            {formatKcal(mealsTotal(meals).kcal)}
          </AppText>
        )
      }>
      <ListCard>
        {meals.map((meal) => (
          <MealRow key={meal.id} meal={meal} />
        ))}
      </ListCard>
    </Section>
  );
}

function MealRow({ meal }: { meal: DiaryMeal }) {
  const router = useRouter();
  const { draft, media } = useServices();
  const replaceDraft = useReplaceDraft();
  const { hideNumbers } = useSettings();
  const kcal = formatKcal(totalNutrients(meal.items).kcal);
  const count = formatCount(meal.items.length, 'item');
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
          // The same for every meal. An icon for how it was logged, such as a pencil, would look like a button for that.
          <IconTile icon="diary" tone="neutral" size={THUMBNAIL} />
        )
      }
      chevron
      onPress={() =>
        replaceDraft(() => {
          draft.getState().edit(meal);
          router.navigate('/review');
        })
      }
    />
  );
}

function EmptyDay({ isToday, day, recent }: { isToday: boolean; day: Day; recent: DiaryMeal[] }) {
  const router = useRouter();
  const { draft } = useServices();
  const replaceDraft = useReplaceDraft();
  const startLogging = useStartLogging();
  return (
    <>
      <EmptyState
        icon="diary"
        title={isToday ? 'Nothing logged yet' : 'Nothing logged this day'}
        text={
          recent.length > 0
            ? 'Log something you had before, or add something new.'
            : 'Take a photo, import a screenshot or short video, scan a barcode, or simply type what you had.'
        }>
        <Button variant="secondary" icon="add" label="Log food" onPress={() => startLogging(day)} />
      </EmptyState>
      {recent.length > 0 ? (
        <Section title="Log again">
          <ListCard>
            {recent.map((meal) => (
              <ListRow
                key={meal.id}
                title={meal.title}
                accessibilityHint="Starts a new meal with its foods"
                trailing={<Icon name="add" color="primary" />}
                onPress={() => {
                  // A second tap can still land here while the check screen slides in over the diary. It would ask
                  // about an unfinished meal, which is the one that the first tap has just started.
                  if (router.canDismiss()) return;
                  replaceDraft(() => {
                    draft.getState().repeat(meal, day);
                    router.navigate('/review');
                  });
                }}
              />
            ))}
          </ListCard>
        </Section>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  headerStacked: { flexWrap: 'wrap', justifyContent: 'flex-end' },
  title: { flex: 1 },
  titleStacked: { width: '100%' },
  // As tall as the round buttons beside it, also where large text makes the button itself a little taller. The line would
  // otherwise grow with it, and everything below would move whenever another day than today is shown.
  backToToday: { height: TOUCH, justifyContent: 'center' },
  thumbnail: { width: THUMBNAIL, height: THUMBNAIL, borderRadius: radius.md },
});
