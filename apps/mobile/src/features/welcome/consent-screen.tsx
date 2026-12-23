import { useLocalSearchParams, useRouter } from 'expo-router';
import { useUpdateSettings } from '@/data/queries';
import { AI_CONSENT_VERSION } from '@/data/settings-repository';
import { AI_ROUTES } from '@/features/add/use-ai-gate';
import { Button } from '@/ui/controls';
import { Card, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';

const FACTS = [
  {
    title: 'What is sent',
    text: 'The picture, still images from your video, or the text you type, plus a random id that limits how often the service is used. Location and other photo details are removed first. When you ask for a correction, the foods and amounts of that meal are sent too.',
  },
  {
    title: 'Who receives it',
    text: 'Our server, which passes it to Anthropic, the company behind the Claude AI models. Our server does not keep your pictures or text. Anthropic normally deletes them within 30 days.',
  },
  { title: 'What is never sent', text: 'The rest of your diary, your age and body details, your target and your saved photos.' },
] as const;

export function ConsentScreen() {
  const router = useRouter();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const updateSettings = useUpdateSettings();
  const destination = AI_ROUTES.find((route) => route === next);

  const allow = () =>
    updateSettings.mutate(
      { aiConsent: { version: AI_CONSENT_VERSION, at: new Date().toISOString() } },
      { onSuccess: () => (destination ? router.dismissTo(destination) : router.back()) },
    );

  return (
    <Screen
      footer={
        <>
          <Button label="Allow AI analysis" busy={updateSettings.isPending} onPress={allow} />
          <Button variant="secondary" label="Log without AI" onPress={() => router.dismissTo('/search')} />
        </>
      }>
      <AppText variant="title">Let AI look at your food?</AppText>
      <AppText>AI works out what is on the plate and how much. It can be wrong, so you always check the result.</AppText>
      {FACTS.map(({ title, text }) => (
        <Card key={title}>
          <AppText variant="label">{title}</AppText>
          <AppText color="textMuted">{text}</AppText>
        </Card>
      ))}
      <AppText variant="small" color="textMuted">
        Please avoid people, documents and other private things in the picture. You can turn this off in Settings. Search, barcodes and manual
        entry work without it.
      </AppText>
    </Screen>
  );
}
