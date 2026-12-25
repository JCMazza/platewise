import { MINIMUM_AGE } from '@platewise/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '@/data/queries';
import { useIsTyping } from '@/features/settings/use-is-typing';
import { useSaveSettings } from '@/features/settings/use-save-settings';
import { Button, Field } from '@/ui/controls';
import { parseAmount } from '@/ui/format';
import type { IconName } from '@/ui/icon';
import { IconTile, LegalNote, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { space } from '@/ui/theme';

/** What the app stands for, said once before anything is asked. */
const PROMISES: readonly { icon: IconName; title: string; detail: string }[] = [
  { icon: 'camera', title: 'Photo, screenshot or a few words', detail: 'AI drafts the meal. The calories come from a food database.' },
  { icon: 'check', title: 'You check before anything is saved', detail: 'Estimates show a range, never false precision.' },
  { icon: 'privacy', title: 'No account, no ads', detail: 'Your diary is stored on this phone. Export or delete it at any time.' },
];

/** What the question takes with its button and the small print: the boxes and gaps, and the lines of text at the normal size. */
const QUESTION = { boxes: 184, text: 82 } as const;

/**
 * Whether the question can stay in view at the lower end of the screen. On a small phone with large text it would take more
 * than half of the window there, and most of the rest while the keyboard is open. So it comes at the end of the page instead.
 */
function useRoomBelow(): boolean {
  const { height, fontScale } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  // No text of the app grows to more than twice its size.
  return QUESTION.boxes + QUESTION.text * Math.min(fontScale, 2) + bottom <= height / 2;
}

/** One question, then straight to the first meal. */
export function WelcomeScreen() {
  const router = useRouter();
  const { ageGate } = useSettings();
  const saveSettings = useSaveSettings();
  const [text, setText] = useState('');
  const [isTyping, setIsTyping] = useIsTyping();
  const staysInView = useRoomBelow();
  const age = parseAmount(text);
  // One digit is most likely the start of a higher age. It is never taken for the answer, because nothing leads back from the page for minors.
  const isValid = age !== undefined && age >= 10 && age <= 120;
  // While the rest may still follow, it is not called wrong either.
  const isUnfinished = isTyping && age !== undefined && age >= 1 && age < 10;

  if (ageGate === 'minor') return <MadeForAdults />;

  const question = (
    <>
      <View style={styles.question}>
        <Field
          label="How old are you?"
          keyboardType="number-pad"
          value={text}
          onChangeText={(next) => {
            setIsTyping(true);
            setText(next);
          }}
          onBlur={() => setIsTyping(false)}
          maxLength={3}
          hint="Your answer stays on this phone."
          error={text.trim() === '' || isValid || isUnfinished ? undefined : 'Enter your age in years'}
        />
        <Button
          label="Continue"
          disabled={!isValid}
          busy={saveSettings.isPending}
          onPress={() => age !== undefined && saveSettings.mutate({ ageGate: age >= MINIMUM_AGE ? 'adult' : 'minor' })}
        />
      </View>
      <LegalNote link="Privacy" onPress={() => router.navigate('/privacy')}>
        Platewise gives estimates, not medical advice.
      </LegalNote>
    </>
  );

  return (
    // In the footer the question is in view next to its button at any time, also above the keyboard.
    <Screen insetTop footer={staysInView ? question : undefined}>
      <View style={styles.page}>
        <View style={styles.intro}>
          <View style={styles.masthead}>
            {/* The name of the app, not a heading of its own: the headline below is the title of this screen. */}
            <AppText variant="overline" color="primary" accessibilityRole="text">
              Platewise
            </AppText>
            <AppText variant="display" balanced>
              Know what’s on your plate
            </AppText>
          </View>
          <AppText color="textMuted" balanced>
            Take a photo, share a screenshot or type what you had. You check the result before it is saved.
          </AppText>
        </View>
        <View style={styles.promises}>
          {PROMISES.map(({ icon, title, detail }) => (
            // Read out as one sentence, not as two stops per row.
            <View key={title} accessible accessibilityLabel={`${title}. ${detail}`} style={styles.promise}>
              <IconTile icon={icon} />
              <View style={styles.promiseText}>
                <AppText variant="label">{title}</AppText>
                <AppText variant="small" color="textMuted" balanced>
                  {detail}
                </AppText>
              </View>
            </View>
          ))}
        </View>
        {staysInView ? null : <View style={styles.end}>{question}</View>}
      </View>
    </Screen>
  );
}

/** Where someone under 18 ends up, and stays. There is nothing to do here, so nothing asks to be pressed. */
function MadeForAdults() {
  return (
    <Screen insetTop>
      <View style={styles.calm}>
        <IconTile icon="heart" size={56} />
        <AppText variant="title" balanced>
          Platewise is made for adults
        </AppText>
        <AppText>
          Counting calories is not a good fit while you are still growing, so we can’t set you up here. If you have questions about food or
          your body, a doctor, a school nurse or an adult you trust is a good person to ask.
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: space.xl },
  intro: { gap: space.md, paddingTop: space.xxl },
  // The name sits closer to the headline than the sentence below does, so the two read as one.
  masthead: { gap: space.sm },
  promises: { gap: space.lg },
  promise: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  promiseText: { flex: 1, gap: space.xs },
  question: { gap: space.lg, paddingTop: space.sm },
  // The question and the small print keep the distance they have in the footer.
  end: { gap: space.sm },
  calm: { gap: space.xl, paddingTop: space.xxl },
});
