import { useRouter } from 'expo-router';
import { Keyboard } from 'react-native';
import { hasAiConsent } from '@/data/settings-repository';
import { useSettings } from '@/data/queries';
import { useAfterConsent } from '@/features/add/use-ai-gate';
import type { DraftState } from '@/features/draft/draft-store';
import { useServices } from '@/services/app-services';
import { Field } from '@/ui/controls';
import { Card } from '@/ui/layout';

/** Sends the correction that was typed, or asks for AI first where it is not allowed yet. */
export function useSendCorrection() {
  const router = useRouter();
  const { draft } = useServices();
  const isAllowed = hasAiConsent(useSettings());
  return () => {
    const { correction, revise } = draft.getState();
    const instruction = correction.trim();
    if (!instruction) return;
    // The field is switched off while the correction runs. With the cursor still in it, Android would move on to
    // the next field, the name of the meal, and bring the keyboard along.
    Keyboard.dismiss();
    if (isAllowed) void revise(instruction);
    else router.navigate({ pathname: '/consent', params: { next: '/review', then: 'correct' } });
  };
}

/** Corrections in plain words: "the rice was only half that", "it was turkey, not chicken". */
export function FixIt({ state: { busy, correction } }: { state: DraftState }) {
  const { draft } = useServices();
  const send = useSendCorrection();
  const isBusy = busy !== undefined;
  const hasText = correction.trim() !== '';
  useAfterConsent('correct', send);

  return (
    <Card>
      <Field
        label="Something not right?"
        hint="Say what to change, and AI corrects the meal."
        placeholder="“It was turkey, not chicken”"
        value={correction}
        onChangeText={draft.getState().setCorrection}
        maxLength={500}
        editable={!isBusy}
        grows
        returnKeyType="send"
        onSubmitEditing={send}
        // In the field and not below it. The keyboard would cover it there, and leave only the button that saves the meal in view.
        action={{
          icon: 'send',
          label: 'Fix it',
          disabled: !hasText || isBusy,
          // The notice about the wait is at the top of the screen, out of sight for whoever has come back down here.
          busy: hasText && busy === 'revising',
          onPress: send,
        }}
      />
    </Card>
  );
}
