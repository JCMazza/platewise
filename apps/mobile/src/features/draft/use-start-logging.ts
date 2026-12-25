import type { Day } from '@platewise/core';
import { useRouter } from 'expo-router';
import { useServices } from '@/services/app-services';
import { useReplaceDraft } from './use-replace-draft';

/** Starts a new meal for a day (today if none is given) and opens the ways to log food. */
export function useStartLogging() {
  const router = useRouter();
  const { draft } = useServices();
  const replaceDraft = useReplaceDraft();
  return (day?: Day) =>
    replaceDraft(() => {
      draft.getState().startNew(day);
      router.navigate('/add');
    });
}
