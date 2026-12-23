import { Alert } from 'react-native';
import { useServices } from '@/services/app-services';
import { hasUnsavedWork } from './draft-store';

/** Runs `start`, which replaces the draft, after asking if that would lose an unfinished meal. */
export function useReplaceDraft() {
  const { draft } = useServices();
  return (start: () => void) => {
    if (!hasUnsavedWork(draft.getState())) {
      start();
      return;
    }
    Alert.alert('You have an unfinished meal', 'Starting something else discards it.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Discard it', style: 'destructive', onPress: start },
    ]);
  };
}
