import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Suspense, use, useEffect, useState, type ReactNode } from 'react';
import { AppNavigator } from '@/navigation/app-navigator';
import { ServicesProvider, type AppServices } from '@/services/app-services';
import { createAppServices } from '@/services/create-app-services';
import { Button } from '@/ui/controls';
import { Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';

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
      <AppText variant="title">Something went wrong</AppText>
      <AppText color="textMuted">Your diary is still on this phone. {error.message}</AppText>
    </Screen>
  );
}
