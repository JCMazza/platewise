import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useServices } from '@/services/app-services';
import { Button, Chip, ChipRow, Field } from '@/ui/controls';
import { Screen, Section } from '@/ui/layout';
import { AppText } from '@/ui/text';

/** Sample descriptions, each short enough to fit a chip on a narrow phone. */
const EXAMPLES: readonly string[] = ['Porridge with a banana and honey', 'Cheese sandwich and an apple', '150 g pasta with tomato sauce'];

/** Room for a few lines, like a note. The field grows with the text. */
const NOTE_HEIGHT = 144;

export function DescribeScreen() {
  const router = useRouter();
  // Words that somebody has searched for in vain.
  const params = useLocalSearchParams<{ text?: string }>();
  const { draft } = useServices();
  const [text, setText] = useState(params.text ?? '');
  // An example may replace another example, never the user's own words.
  const offersExamples = !text.trim() || EXAMPLES.includes(text);
  /** A slow phone takes a moment to leave the screen, and a second tap must not send the words again. */
  const handled = useRef(false);

  const submit = () => {
    if (handled.current) return;
    handled.current = true;
    void draft.getState().describe(text.trim());
    router.dismissTo('/review');
  };

  return (
    <Screen footer={<Button label="Continue" disabled={!text.trim()} onPress={submit} />}>
      {/* The question is the title of the screen. The field below carries it as its spoken label. */}
      <AppText variant="title">What did you have?</AppText>
      <Field
        label="What did you have?"
        labelHidden
        hint={'Amounts help most: “200\u00a0g rice, chicken curry, 1\u00a0tbsp oil”. Any language works, and so does your keyboard’s dictation.'}
        placeholder="Two eggs on toast with butter, and a latte"
        value={text}
        onChangeText={setText}
        autoFocus
        multiline
        maxLength={1000}
        style={styles.note}
      />
      {offersExamples ? (
        <Section title="Try an example">
          <ChipRow>
            {/* A chip takes no hint, so its spoken name says what it is. */}
            {EXAMPLES.map((example) => (
              <Chip key={example} label={example} accessibilityLabel={`Example: ${example}`} onPress={() => setText(example)} />
            ))}
          </ChipRow>
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  note: { minHeight: NOTE_HEIGHT, textAlignVertical: 'top' },
});
