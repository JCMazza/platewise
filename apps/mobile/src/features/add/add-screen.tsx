import { useRouter } from 'expo-router';
import { useRecentMeals, useSettings } from '@/data/queries';
import { hasAiConsent } from '@/data/settings-repository';
import { useImportMedia } from '@/features/capture/use-import-media';
import { useServices } from '@/services/app-services';
import { Icon, type IconName } from '@/ui/icon';
import { Card, ListRow, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { useAiGate } from './use-ai-gate';

export function AddScreen() {
  const router = useRouter();
  const openWithAi = useAiGate();
  const importMedia = useImportMedia();
  const isAiAllowed = hasAiConsent(useSettings());
  const { draft, newId } = useServices();
  const { data: recent = [] } = useRecentMeals(5);

  const options: { icon: IconName; title: string; detail: string; onPress: () => void }[] = [
    { icon: 'camera', title: 'Photo or short video', detail: 'Point the camera at your food', onPress: () => openWithAi('/capture') },
    {
      icon: 'image',
      title: 'Import a screenshot, photo or video',
      detail: 'Delivery orders, menus, recipes and labels work too',
      onPress: () => (isAiAllowed ? void importMedia() : openWithAi('/add')),
    },
    { icon: 'describe', title: 'Describe it', detail: '“Two eggs on toast with butter”', onPress: () => openWithAi('/describe') },
    { icon: 'barcode', title: 'Scan a barcode', detail: 'Free, always', onPress: () => router.push('/barcode') },
    { icon: 'search', title: 'Search foods', detail: 'Works offline', onPress: () => router.push('/search') },
    { icon: 'manual', title: 'Enter it yourself', detail: 'Type a name and the values you know', onPress: () => router.push('/quick-add') },
  ];

  const addAgain = (meal: (typeof recent)[number]) => {
    for (const item of meal.items) draft.getState().addItem({ ...item, id: newId() }, meal.origin);
    router.dismissTo('/review');
  };

  return (
    <Screen>
      <Card>
        {options.map(({ icon, title, detail, onPress }) => (
          <ListRow key={title} title={title} detail={detail} leading={<Icon name={icon} color="primary" size={26} />} onPress={onPress} />
        ))}
      </Card>
      {recent.length > 0 ? (
        <Card>
          <AppText variant="heading">Recent</AppText>
          {recent.map((meal) => (
            <ListRow key={meal.id} title={meal.title} trailing={<Icon name="add" color="primary" />} onPress={() => addAgain(meal)} />
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
