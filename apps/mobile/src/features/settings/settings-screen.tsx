import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Alert, StyleSheet, Switch, View } from 'react-native';
import { useDeleteEverything, useSettings, useUpdateSettings } from '@/data/queries';
import { hasAiConsent } from '@/data/settings-repository';
import { useServices } from '@/services/app-services';
import { formatKcal } from '@/ui/format';
import { Icon } from '@/ui/icon';
import { Card, ListRow, Row, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { TOUCH, useColors } from '@/ui/theme';

export function SettingsScreen() {
  const router = useRouter();
  const settings = useSettings();
  const updateSettings = useUpdateSettings();
  const { exportDiary } = useServices();
  const deleteEverything = useDeleteEverything();
  const exporting = useMutation({
    mutationFn: exportDiary,
    onError: () => Alert.alert('Export failed', 'The diary could not be exported. Please try again.'),
  });
  const forward = <Icon name="forward" color="textMuted" size={18} />;

  const confirmDelete = () =>
    Alert.alert('Delete everything?', 'Your diary, photos, target and settings will be removed from this phone. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete everything',
        style: 'destructive',
        onPress: () =>
          deleteEverything.mutate(undefined, {
            onError: () => Alert.alert('Not everything was deleted', 'Please try again.'),
          }),
      },
    ]);

  return (
    <Screen inTabs>
      <AppText variant="title">Settings</AppText>
      <Card>
        <ListRow
          title="Daily target"
          detail={settings.target ? (settings.hideNumbers ? 'Set' : formatKcal(settings.target.kcal)) : 'Not set'}
          trailing={forward}
          onPress={() => router.push('/target')}
        />
        <SwitchRow
          title="Hide numbers"
          detail="Keep a food diary without calories and macros."
          value={settings.hideNumbers}
          onChange={(hideNumbers) => updateSettings.mutate({ hideNumbers })}
        />
        <SwitchRow
          title="AI analysis"
          detail="Lets AI read your pictures, videos and descriptions."
          value={hasAiConsent(settings)}
          onChange={(isOn) => (isOn ? router.push('/consent') : updateSettings.mutate({ aiConsent: null }))}
        />
      </Card>
      <Card>
        <ListRow title="Export diary" detail="A CSV file for any spreadsheet" trailing={forward} onPress={() => exporting.mutate()} />
        <ListRow title="Delete all my data" detail="Diary, photos, target and settings" trailing={forward} onPress={confirmDelete} />
      </Card>
      <Card>
        <ListRow title="How it works and where the data comes from" trailing={forward} onPress={() => router.push('/about')} />
      </Card>
    </Screen>
  );
}

function SwitchRow({ title, detail, value, onChange }: { title: string; detail: string; value: boolean; onChange: (value: boolean) => void }) {
  const colors = useColors();
  return (
    <Row style={styles.switchRow}>
      <View style={styles.grow}>
        <AppText variant="label">{title}</AppText>
        <AppText variant="small" color="textMuted">
          {detail}
        </AppText>
      </View>
      <Switch
        accessibilityLabel={title}
        accessibilityHint={detail}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.primary, false: colors.border }}
        thumbColor={colors.surface}
      />
    </Row>
  );
}

const styles = StyleSheet.create({
  switchRow: { minHeight: TOUCH },
  grow: { flex: 1, gap: 2 },
});
