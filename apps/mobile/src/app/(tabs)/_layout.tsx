import { Tabs } from 'expo-router/js-tabs';
import { useRecoverImport } from '@/features/capture/use-import-media';
import { TabBar } from '@/navigation/tab-bar';
import { useColors } from '@/ui/theme';

export default function TabsLayout() {
  const colors = useColors();
  useRecoverImport();
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}>
      <Tabs.Screen name="index" options={{ title: 'Diary' }} />
      <Tabs.Screen name="trends" options={{ title: 'Trends' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
