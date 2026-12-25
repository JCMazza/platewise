import { useRouter } from 'expo-router';
import { useServices } from '@/services/app-services';
import { useDialog } from '@/ui/dialog';
import { hasUnsavedWork } from './draft-store';

/** What would be lost, as the question has it: a meal that is not in the diary yet, or the changes to one that is. */
const QUESTION = {
  newMeal: {
    title: 'You have an unfinished meal',
    message: 'Starting something else discards it.',
    open: 'Open it',
    discard: 'Discard it',
    keep: 'Keep it',
  },
  savedMeal: {
    title: 'You have unsaved changes',
    message: 'Starting something else discards them. Your diary keeps the meal as it was saved.',
    open: 'Open the meal',
    discard: 'Discard changes',
    keep: 'Keep them',
  },
} as const;

/** Leads to the check screen, to go on with the meal that is there. */
export function useOpenDraft() {
  const router = useRouter();
  // From the tabs the check screen opens on top of them. A tap can still reach the tabs while
  // another screen slides in over them, though, and that screen may be the check screen itself.
  // With anything above the tabs the way is therefore back to the check screen that is open, or a
  // new one in place of the screen on top: a second one never lies on the first.
  return () => (router.canDismiss() ? router.dismissTo('/review') : router.navigate('/review'));
}

/**
 * Runs `start`, which replaces the draft, after asking if that would lose something. The question
 * offers to go on with the meal instead: not every screen it is asked on has another way there.
 */
export function useReplaceDraft() {
  const { draft } = useServices();
  const showDialog = useDialog();
  const openDraft = useOpenDraft();
  return (start: () => void) => {
    const state = draft.getState();
    if (!hasUnsavedWork(state)) {
      start();
      return;
    }
    const { title, message, open, discard, keep } = state.draft.mealId ? QUESTION.savedMeal : QUESTION.newMeal;
    showDialog({
      title,
      message,
      actions: [
        // The meal may have been saved while the question was up. Then there is nothing to open.
        { label: open, onPress: () => hasUnsavedWork(draft.getState()) && openDraft() },
        { label: discard, role: 'destructive', onPress: start },
        { label: keep, role: 'cancel' },
      ],
    });
  };
}
