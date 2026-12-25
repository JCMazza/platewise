import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { AI_CONSENT_VERSION } from '@/data/settings-repository';
import { AI_ROUTES, AI_STEPS } from '@/features/add/use-ai-gate';
import { useSaveSettings } from '@/features/settings/use-save-settings';
import { Button } from '@/ui/controls';
import type { IconName } from '@/ui/icon';
import { IconTile, LegalNote, ListCard, Screen, SmallPrint } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { space } from '@/ui/theme';

/** What a yes means. The privacy notes say the same at greater length: change the two together. */
const FACTS: readonly { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'export',
    title: 'What is sent',
    text: 'The picture, still images from your video, or the text you type, plus a random id that limits how often the service is used. Location and other photo details are removed first. When you ask for a correction, the foods and amounts of that meal are sent too.',
  },
  {
    icon: 'ai',
    title: 'Who receives it',
    text: 'The Platewise server, which passes it to Anthropic, the company behind the Claude AI models. The server does not keep your pictures or text. Anthropic normally deletes them within 30 days.',
  },
  {
    icon: 'privacy',
    title: 'What is never sent',
    text: 'The rest of your diary, your age and body details and your target. Pictures already in your diary are not sent again.',
  },
];

export function ConsentScreen() {
  const router = useRouter();
  const { next, then } = useLocalSearchParams<{ next?: string; then?: string }>();
  const saveSettings = useSaveSettings();
  const destination = AI_ROUTES.find((route) => route === next);
  const step = AI_STEPS.find((name) => name === then);
  // The search is where to go on without AI for someone who was about to log food. Asked from the settings or
  // from a meal that is being corrected, nobody was on the way there.
  const fromLogging = destination !== undefined && destination !== '/review';

  // Opened by a link from outside the app, the screen has nothing behind it to go back to.
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const allow = () =>
    saveSettings.mutate(
      { aiConsent: { version: AI_CONSENT_VERSION, at: new Date().toISOString() } },
      { onSuccess: () => (destination ? router.dismissTo(step ? { pathname: destination, params: { then: step } } : destination) : leave()) },
    );

  return (
    <Screen
      footer={
        <>
          <Button label="Allow AI analysis" busy={saveSettings.isPending} onPress={allow} />
          <Button
            variant="secondary"
            label={fromLogging ? 'Log without AI' : 'Not now'}
            onPress={() => (fromLogging ? router.dismissTo('/search') : leave())}
          />
        </>
      }>
      <View style={styles.intro}>
        <AppText variant="title" balanced>
          Let AI look at your food?
        </AppText>
        <AppText color="textMuted">AI works out what is on the plate and how much. It can be wrong, so you always check the result.</AppText>
      </View>
      <ListCard>
        {FACTS.map(({ icon, title, text }) => (
          <View key={title} style={styles.fact}>
            <IconTile icon={icon} />
            <View style={styles.factText}>
              <AppText variant="label" accessibilityRole="header">
                {title}
              </AppText>
              <AppText variant="small" color="textMuted">
                {text}
              </AppText>
            </View>
          </View>
        ))}
      </ListCard>
      <View style={styles.closing}>
        <SmallPrint>
          Please avoid people, documents and other private things in the picture. You can turn this off in Settings. Search, barcodes and manual
          entry work without it.
        </SmallPrint>
        <LegalNote link="privacy notes" onPress={() => router.navigate('/privacy')}>
          Read the full details in the
        </LegalNote>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: space.sm },
  // The texts run over several lines, so the icon stays with the first one.
  fact: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.lg },
  factText: { flex: 1, gap: space.xs },
  // The note below brings its own room for a finger, so the two need little between them to read as one block.
  closing: { gap: space.xs, paddingHorizontal: space.sm },
});
