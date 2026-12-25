import { useUpdateSettings } from '@/data/queries';
import { useDialog } from '@/ui/dialog';

/** Saves a change of the settings, and says so when that fails. Without a word, the button or the switch would only go back to how it was. */
export function useSaveSettings() {
  const showDialog = useDialog();
  return useUpdateSettings({ onError: () => showDialog({ title: 'That could not be saved', message: 'Please try again.' }) });
}
