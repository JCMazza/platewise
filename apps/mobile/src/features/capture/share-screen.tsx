import { useIncomingShare } from 'expo-sharing';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator } from 'react-native';
import { hasAiConsent } from '@/data/settings-repository';
import { useSettings } from '@/data/queries';
import { useServices } from '@/services/app-services';
import { Button } from '@/ui/controls';
import { Card, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';

/** Receives a screenshot, picture or video shared from another app. */
export function ShareScreen() {
  const router = useRouter();
  const { draft } = useServices();
  const isAllowed = hasAiConsent(useSettings());
  const { resolvedSharedPayloads, isResolving, error, clearSharedPayloads } = useIncomingShare();
  const handled = useRef(false);

  const shared = resolvedSharedPayloads.find((payload) => payload.contentType === 'image' || payload.contentType === 'video');
  const uri = shared && 'contentUri' in shared ? shared.contentUri : undefined;
  const kind = shared?.contentType === 'video' ? 'video' : 'screenshot';

  useEffect(() => {
    if (!isAllowed || !uri || handled.current) return;
    handled.current = true;
    const state = draft.getState();
    // A meal being put together is kept; the shared picture is added to it.
    const isUntouched = state.draft.items.length === 0 || state.draft === state.opened;
    if (!state.busy && isUntouched) state.startNew();
    // The shared file is deleted when the payload is cleared, so keep it until a retry is no longer needed.
    void state.scan({ kind, uri }).finally(() => {
      const { busy, canRetry } = draft.getState();
      if (!busy && !canRetry) clearSharedPayloads();
    });
    router.dismissTo('/review');
  }, [clearSharedPayloads, draft, isAllowed, kind, router, uri]);

  if (!isAllowed) return <Redirect href={{ pathname: '/consent', params: { next: '/handle-share' } }} />;
  if (isResolving || uri) {
    return (
      <Screen insetTop>
        <ActivityIndicator accessibilityLabel="Opening the shared picture" />
      </Screen>
    );
  }
  return (
    <Screen insetTop>
      <Card>
        <AppText variant="heading">Nothing to import</AppText>
        <AppText color="textMuted">{error ? 'The shared file could not be opened.' : 'Share a picture or a video to log it.'}</AppText>
        <Button label="Go to diary" onPress={() => router.dismissTo('/')} />
      </Card>
    </Screen>
  );
}
