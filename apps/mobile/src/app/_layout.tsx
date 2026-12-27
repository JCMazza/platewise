import { QueryClient, QueryClientProvider, type Query } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import type { ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Suspense, use, useEffect, useRef, useState, type ReactNode } from 'react';
import { isDamaged, setDamagedDiaryAside } from '@/data/expo-database';
import { AppNavigator } from '@/navigation/app-navigator';
import { ServicesProvider, type AppServices } from '@/services/app-services';
import { createAppServices } from '@/services/create-app-services';
import { Button } from '@/ui/controls';
import { DialogProvider, useDialog } from '@/ui/dialog';
import { FONT_FILES } from '@/ui/fonts';
import { EmptyState, Screen } from '@/ui/layout';

export const unstable_settings = { anchor: '(tabs)' };

void SplashScreen.preventAutoHideAsync();

/**
 * What `queries.ts` reads besides the day on screen: the lists of earlier meals, and the days of a week or a month for the dots
 * above the diary and the chart.
 */
const MANY_DAYS = ['recent', 'trend'];
/**
 * A day that cannot be read looks like one without meals, and with a damaged file it would stay like that. So the error screen
 * takes over. It does not for what goes through many days, which happens at every start: one damaged page somewhere in them must
 * not keep anybody from the days that can still be read.
 */
const needsErrorScreen = (error: Error, { queryKey }: Query) => isDamaged(error) && !MANY_DAYS.some((name) => queryKey.includes(name));

const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      // All data is on the phone, so it only changes when the app changes it.
      queries: { staleTime: Infinity, networkMode: 'always', retry: false, throwOnError: needsErrorScreen },
      mutations: { networkMode: 'always' },
    },
  });

export default function RootLayout() {
  const [services] = useState(createAppServices);
  // As new as the services when the app starts again after an error. An earlier one would still hold that error, or an earlier diary.
  const [queryClient] = useState(createQueryClient);
  const [hasFonts, fontError] = useFonts(FONT_FILES);
  // Without its fonts the app still works, in the system typeface. The splash screen covers the wait.
  if (!hasFonts && !fontError) return null;
  return (
    <QueryClientProvider client={queryClient}>
      <Suspense fallback={null}>
        <LoadedServices services={services}>
          <AppNavigator />
          <HideSplash />
        </LoadedServices>
      </Suspense>
    </QueryClientProvider>
  );
}

function LoadedServices({ services, children }: { services: Promise<AppServices>; children: ReactNode }) {
  return <ServicesProvider services={use(services)}>{children}</ServicesProvider>;
}

function HideSplash() {
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);
  return null;
}

export function ErrorBoundary(props: ErrorBoundaryProps) {
  // The dialogs of the other screens come with the navigator, which is gone when this one shows.
  return (
    <DialogProvider>
      <Failure {...props} />
    </DialogProvider>
  );
}

function Failure({ error, retry }: ErrorBoundaryProps) {
  const showDialog = useDialog();
  const [isStarting, setIsStarting] = useState(false);
  /** A slow phone takes a moment to close the dialog, and a second tap must not move the files again. */
  const handled = useRef(false);
  useEffect(() => {
    console.error(error);
  }, [error]);

  const startNewDiary = () => {
    if (handled.current) return;
    handled.current = true;
    setIsStarting(true);
    setDamagedDiaryAside().then(retry, (cause: unknown) => {
      console.error(cause);
      handled.current = false;
      setIsStarting(false);
      showDialog({ title: 'No new diary was started', message: 'The damaged file could not be moved, so nothing was changed. Please try again.' });
    });
  };
  const confirmNewDiary = () =>
    showDialog({
      title: 'Start a new diary?',
      message:
        'The file of your diary is damaged. The meals, target and settings you have kept so far will not be in the new diary. ' +
        'The damaged file stays on this phone.',
      actions: [
        { label: 'Start a new diary', onPress: startNewDiary },
        { label: 'Cancel', role: 'cancel' },
      ],
    });

  return (
    <Screen
      insetTop
      footer={
        <>
          <Button label="Try again" disabled={isStarting} onPress={() => void retry()} />
          {/* Only for a damaged file. After any other failure a new diary would end up on this screen just the same. */}
          {isDamaged(error) ? <Button label="Start a new diary" variant="plain" busy={isStarting} onPress={confirmNewDiary} /> : null}
        </>
      }>
      <HideSplash />
      <EmptyState icon="warning" title="Something went wrong" text={`Your diary is still on this phone. ${error.message}`} />
    </Screen>
  );
}
