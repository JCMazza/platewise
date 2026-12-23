import { addDays, buildTrend, type Day } from '@platewise/core';
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useServices } from '@/services/app-services';
import type { Settings } from './settings-repository';

const keys = { meals: ['meals'] as const, settings: ['settings'] as const };

export function useDayMeals(day: Day) {
  const { meals } = useServices();
  return useQuery({ queryKey: [...keys.meals, 'day', day], queryFn: () => meals.forDays(day, day) });
}

export function useRecentMeals(limit: number, search = '') {
  const { meals } = useServices();
  return useQuery({
    queryKey: [...keys.meals, 'recent', limit, search],
    queryFn: () => meals.recent(limit, search),
    placeholderData: (previous) => previous,
  });
}

export function useTrend(end: Day, length: number) {
  const { meals } = useServices();
  return useQuery({
    queryKey: [...keys.meals, 'trend', end, length],
    queryFn: async () => buildTrend(await meals.forDays(addDays(end, 1 - length), end), end, length),
  });
}

export function useRefreshMeals() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: keys.meals });
}

export function useDeleteMeal() {
  const { meals, media } = useServices();
  const refresh = useRefreshMeals();
  return useMutation({
    mutationFn: async ({ id, photo }: { id: string; photo?: string }) => {
      await meals.delete(id);
      if (photo) media.deletePhoto(photo);
    },
    onSuccess: refresh,
  });
}

/** Loaded once behind the splash screen, so screens can read settings without a loading state. */
export function useSettings(): Settings {
  const { settings } = useServices();
  return useSuspenseQuery({ queryKey: keys.settings, queryFn: () => settings.load() }).data;
}

export function useUpdateSettings() {
  const { settings } = useServices();
  const client = useQueryClient();
  return useMutation({
    // One at a time, each on top of the stored value, so quick changes cannot undo each other.
    scope: { id: 'settings' },
    mutationFn: async (change: Partial<Settings>) => {
      const next = { ...(await settings.load()), ...change };
      await settings.save(next);
      return next;
    },
    onSuccess: (next) => client.setQueryData(keys.settings, next),
  });
}

export function useDeleteEverything() {
  const { meals, media, settings, draft } = useServices();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await meals.deleteAll();
      await settings.reset();
      media.deleteEverything();
      draft.getState().startNew();
    },
    onSuccess: () => client.resetQueries(),
  });
}
