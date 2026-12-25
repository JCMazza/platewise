import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import type { ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Suspense, use, useEffect, useState, type ReactNode } from 'react';
import { AppNavigator } from '@/navigation/app-navigator';
import { ServicesProvider, type AppServices } from '@/services/app-services';
import { createAppServices } from '@/services/create-app-services';
import { Button } from '@/ui/controls';
import { FONT_FILES } from '@/ui/fonts';
import { EmptyState, Screen } from '@/ui/layout';

export const unstable_settings = { anchor: '(tabs)' };

void SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    // All data is on the phone, so it only changes when the app changes it.
    queries: { staleTime: Infinity, networkMode: 'always', retry: false },
    mutations: { networkMode: 'always' },
  },
});

export default function RootLayout() {
  const [services] = useState(createAppServices);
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

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <Screen insetTop footer={<Button label="Try again" onPress={() => void retry()} />}>
      <HideSplash />
      <EmptyState icon="warning" title="Something went wrong" text={`Your diary is still on this phone. ${error.message}`} />
    </Screen>
  );
}
