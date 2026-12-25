import { getSharedPayloads, useIncomingShare } from 'expo-sharing';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { hasAiConsent } from '@/data/settings-repository';
import { useSettings } from '@/data/queries';
import { hasUnsavedWork } from '@/features/draft/draft-store';
import { useServices } from '@/services/app-services';
import { Button } from '@/ui/controls';
import { EmptyState, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { space, useColors } from '@/ui/theme';

/** Receives a screenshot, picture or video shared from another app. */
export function ShareScreen() {
  const router = useRouter();
  const { draft } = useServices();
  const isAllowed = hasAiConsent(useSettings());
  const { sharedPayloads, resolvedSharedPayloads, error, clearSharedPayloads } = useIncomingShare();
  const handled = useRef(false);

  const shared = resolvedSharedPayloads.find((payload) => payload.contentType === 'image' || payload.contentType === 'video');
  const uri = shared && 'contentUri' in shared ? shared.contentUri : undefined;
  const source = shared?.value;
  const kind = shared?.contentType === 'video' ? 'video' : 'screenshot';
  // The phone has not handed over the file yet. `isResolving` says so only from the second drawing on, and the first would say
  // that there is nothing to import.
  const isOnItsWay = sharedPayloads.length > 0 && resolvedSharedPayloads.length === 0 && !error;

  useEffect(() => {
    if (!isAllowed || !uri || handled.current) return;
    handled.current = true;
    const state = draft.getState();
    // A meal being put together is kept; the shared picture is added to it. One without a food that waits for none makes way: all
    // there is of it is a try that failed, perhaps yesterday.
    if (!hasUnsavedWork(state) || (state.draft.items.length === 0 && !state.busy)) state.startNew();
    // The shared file is deleted when the payload is cleared, so keep it until a retry is no longer needed. Clearing takes whatever
    // the phone holds by then, and that may already be the next picture, which nobody has looked at yet.
    void state.scan({ kind, uri }).finally(() => {
      const { busy, canRetry } = draft.getState();
      const isStillHeld = getSharedPayloads().some((payload) => payload.value === source);
      if (!busy && !canRetry && isStillHeld) clearSharedPayloads();
    });
    router.dismissTo('/review');
  }, [clearSharedPayloads, draft, isAllowed, kind, router, source, uri]);

  // Whoever would rather log without AI starts a meal of today as well. Otherwise the food would go into a meal of the diary that
  // was only looked at before.
  useEffect(() => {
    const state = draft.getState();
    if (!isAllowed && !hasUnsavedWork(state)) state.startNew();
  }, [draft, isAllowed]);

  if (!isAllowed) {
    return (
      <>
        {/* This page is still in view for a moment, behind the question that slides in over it. */}
        <Opening />
        <Redirect href={{ pathname: '/consent', params: { next: '/handle-share' } }} />
      </>
    );
  }
  if (uri || isOnItsWay) return <Opening />;
  return (
    <Screen insetTop footer={<Button label="Go to diary" onPress={() => router.dismissTo('/')} />}>
      <EmptyState icon="image" title="Nothing to import" text={error ? 'The shared file could not be opened.' : 'Share a picture or a video to log it.'} />
    </Screen>
  );
}

/** The moment between arriving and the review screen. `Screen` starts at the top, so the middle of the screen is laid out here. */
function Opening() {
  const colors = useColors();
  return (
    <SafeAreaView style={[styles.opening, { backgroundColor: colors.background }]}>
      {/* One element for screen readers: the line under the spinner says the same as its label. */}
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Opening what you shared"
        accessibilityState={{ busy: true }}
        style={styles.status}>
        <ActivityIndicator size="large" color={colors.primary} />
        <AppText color="textMuted" style={styles.centered}>
          Opening what you shared…
        </AppText>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  opening: { flex: 1, justifyContent: 'center', padding: space.screen },
  status: { alignItems: 'center', gap: space.lg },
  centered: { textAlign: 'center' },
});
