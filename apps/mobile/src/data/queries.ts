import { addDays, buildTrend, type Day } from '@platewise/core';
import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useServices } from '@/services/app-services';
import { deleteEverything, deleteMeal } from './deleting';
import type { MealRepository } from './meal-repository';
import type { Settings } from './settings-repository';

/** `days` is what shows the meals of a stretch of time, `recent` the lists of earlier meals. */
const keys = { days: ['meals', 'days'] as const, recent: ['meals', 'recent'] as const, settings: ['settings'] as const };

const dayMeals = (meals: MealRepository, day: Day) => queryOptions({ queryKey: [...keys.days, day], queryFn: () => meals.forDays(day, day) });

export function useDayMeals(day: Day) {
  const { meals } = useServices();
  return useQuery({
    ...dayMeals(meals, day),
    // The day before stays up for the moment it takes to read the new one, instead of a day with nothing in it.
    placeholderData: keepPreviousData,
  });
}

/**
 * Meals to log again, by the words in their names if there are any. Without words every screen reads one and the same list and
 * takes from it what it has room for. So the next screen has it from the start, and nothing has to move up for it.
 */
export function useRecentMeals(limit = 5, search = '') {
  const { meals } = useServices();
  return useQuery({
    queryKey: [...keys.recent, limit, search],
    queryFn: () => meals.recent(limit, search),
    placeholderData: (previous) => previous,
  });
}

export function useTrend(end: Day, length: number) {
  const { meals } = useServices();
  return useQuery({
    queryKey: [...keys.days, 'trend', end, length],
    queryFn: async () => buildTrend(await meals.forDays(addDays(end, 1 - length), end), end, length),
    // The chart of the other period stays up until the new one is read, instead of an empty screen in between.
    placeholderData: keepPreviousData,
  });
}

/**
 * Reads the diary anew. It is done when the days on screen are up to date, and `next` as well: a day that is about to be
 * shown. A diary that is waited for comes into view the way it stays. Nobody waits for the lists of earlier meals: for them
 * the whole diary is searched, and the day of a meal that was just saved does not show them.
 */
export function useRefreshMeals() {
  const { meals } = useServices();
  const client = useQueryClient();
  return async (next?: Day) => {
    const days = Promise.all([client.invalidateQueries({ queryKey: keys.days }), next && client.prefetchQuery(dayMeals(meals, next))]);
    void client.invalidateQueries({ queryKey: keys.recent });
    await days;
  };
}

/** Deletes the meal that is open on the check screen. The promise fails when something of it is left. */
export function useDeleteMeal() {
  const services = useServices();
  const client = useQueryClient();
  return (meal: { id: string; photo?: string }) =>
    services.draft.getState().remove(meal.id, async () => {
      try {
        await deleteMeal(services, meal);
      } finally {
        // After a failure too: the meal may be gone from the diary, and only cleaning up after it went wrong. The lists of
        // earlier meals come first: a day that has just lost its only meal shows one, and that must not offer the meal again.
        await client.invalidateQueries({ queryKey: keys.recent });
        await client.invalidateQueries({ queryKey: keys.days });
      }
    });
}

/** Loaded once behind the splash screen, so screens can read settings without a loading state. */
export function useSettings(): Settings {
  const { settings } = useServices();
  return useSuspenseQuery({ queryKey: keys.settings, queryFn: () => settings.load() }).data;
}

/** What changes the settings waits for the change before it. */
const SETTINGS_IN_TURN = { id: 'settings' };

/** `onError` is called wherever the user is by then. */
export function useUpdateSettings({ onError }: { onError: () => void }) {
  const { settings } = useServices();
  const client = useQueryClient();
  return useMutation({
    // One at a time, each on top of the stored value, so quick changes cannot undo each other.
    scope: SETTINGS_IN_TURN,
    mutationFn: async (change: Partial<Settings>) => {
      const next = { ...(await settings.load()), ...change };
      await settings.save(next);
      return next;
    },
    onSuccess: (next) => client.setQueryData(keys.settings, next),
    onError,
  });
}

export function useDeleteEverything() {
  const services = useServices();
  const client = useQueryClient();
  const refreshMeals = useRefreshMeals();
  return useMutation({
    // Every setting is stored together with all the others, so one that is still being stored would bring them back.
    scope: SETTINGS_IN_TURN,
    mutationFn: () => deleteEverything(services),
    onSuccess: () => client.resetQueries(),
    // The diary may be gone all the same. The settings stay on screen until it worked: that is where to try again.
    onError: () => refreshMeals(),
  });
}
