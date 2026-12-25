import { useMutation } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useRouter, useScrollToTop } from 'expo-router';
import { useRef } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { useDeleteEverything, useSettings } from '@/data/queries';
import { hasAiConsent } from '@/data/settings-repository';
import { useServices } from '@/services/app-services';
import { ToggleRow } from '@/ui/controls';
import { useDialog } from '@/ui/dialog';
import { formatKcal } from '@/ui/format';
import { IconTile, ListCard, ListRow, Screen, ScreenTitle, Section, SmallPrint } from '@/ui/layout';
import { useSaveSettings } from './use-save-settings';

/** From app.json. Where no app config is embedded, the line at the bottom simply goes without it. */
const VERSION = Constants.expoConfig?.version;

export function SettingsScreen() {
  const router = useRouter();
  const settings = useSettings();
  const saveSettings = useSaveSettings();
  const { exportDiary } = useServices();
  const deleteEverything = useDeleteEverything();
  // It can take seconds. Meanwhile nothing on this page may read or change what is being deleted.
  const isDeleting = deleteEverything.isPending;
  const showDialog = useDialog();
  const exporting = useMutation({
    mutationFn: exportDiary,
    onError: () => showDialog({ title: 'Export failed', message: 'The diary could not be exported. Please try again.' }),
  });

  const confirmDelete = () =>
    showDialog({
      title: 'Delete everything?',
      message: 'Your diary, photos, target and settings will be removed from this phone. This cannot be undone.',
      actions: [
        {
          label: 'Delete everything',
          role: 'destructive',
          onPress: () =>
            deleteEverything.mutate(undefined, {
              onError: () => showDialog({ title: 'Not everything was deleted', message: 'Please try again.' }),
            }),
        },
        { label: 'Cancel', role: 'cancel' },
      ],
    });

  const scroll = useRef<ScrollViewInstance>(null);
  useScrollToTop(scroll);

  return (
    <Screen inTabs scrollRef={scroll}>
      <ScreenTitle title="Settings" />

      <Section title="Your diary">
        <ListCard>
          <ListRow
            title="Daily target"
            value={settings.target ? (settings.hideNumbers ? 'On' : formatKcal(settings.target.kcal)) : 'Not set'}
            leading={<IconTile icon="target" />}
            chevron
            disabled={isDeleting}
            onPress={() => router.navigate('/target')}
          />
          <ToggleRow
            title="Hide numbers"
            detail="Keep a food diary without calories and macros."
            leading={<IconTile icon="hide" />}
            value={settings.hideNumbers}
            disabled={isDeleting}
            onChange={(hideNumbers) => saveSettings.mutate({ hideNumbers })}
          />
          <ToggleRow
            title="AI analysis"
            detail="Lets AI read your pictures, videos and descriptions."
            leading={<IconTile icon="ai" />}
            value={hasAiConsent(settings)}
            disabled={isDeleting}
            onChange={(isOn) => (isOn ? router.navigate('/consent') : saveSettings.mutate({ aiConsent: null }))}
          />
        </ListCard>
      </Section>

      <Section title="Your data">
        <ListCard>
          {/* Neither row opens a screen: one hands a file to the share sheet, the other asks first. So no chevrons. */}
          <ListRow
            title="Export diary"
            detail="A CSV file for any spreadsheet"
            leading={<IconTile icon="export" />}
            busy={exporting.isPending}
            disabled={isDeleting}
            onPress={() => exporting.mutate()}
          />
          <ListRow
            title="Delete all my data"
            detail="Diary, photos, target and settings"
            tone="danger"
            leading={<IconTile icon="trash" tone="danger" />}
            busy={isDeleting}
            onPress={confirmDelete}
          />
        </ListCard>
      </Section>

      <Section title="About">
        <ListCard>
          <ListRow
            title="How it works"
            detail="Estimates, sources and support"
            leading={<IconTile icon="book" />}
            chevron
            onPress={() => router.navigate('/about')}
          />
          <ListRow
            title="Privacy"
            detail="What stays on your phone and what is sent"
            leading={<IconTile icon="privacy" />}
            chevron
            onPress={() => router.navigate('/privacy')}
          />
        </ListCard>
      </Section>

      <SmallPrint>{`Platewise${VERSION ? ` ${VERSION}` : ''} · Estimates, not medical advice.`}</SmallPrint>
    </Screen>
  );
}
