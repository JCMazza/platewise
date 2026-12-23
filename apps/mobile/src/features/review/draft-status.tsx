import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, StyleSheet, View } from 'react-native';
import { hasAiConsent } from '@/data/settings-repository';
import { useSettings } from '@/data/queries';
import { useDraft, useServices } from '@/services/app-services';
import { Button, Chip, ChipRow, Field } from '@/ui/controls';
import { Card, Notice, Row } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { space } from '@/ui/theme';

/** What the analysis is doing, what went wrong, and what it would like to know. */
export function DraftStatus() {
  const router = useRouter();
  const { draft } = useServices();
  const { busy, error, canRetry, undoItems, draft: current } = useDraft((state) => state);
  const { retry, revise, undo, dismissClarification } = draft.getState();
  const { clarification } = current;
  const isEmpty = !busy && !error && !current.demo && !undoItems && !clarification;
  useAnnounceResult();

  return (
    // Stays mounted while empty, because a live region only announces changes inside itself.
    <View style={[styles.status, isEmpty && styles.empty]} accessibilityLiveRegion="polite">
      {busy ? (
        <Notice>
          <Row>
            <ActivityIndicator />
            <View style={styles.grow}>
              <AppText variant="label">{busy === 'analyzing' ? 'Working out what this is…' : 'Applying your correction…'}</AppText>
              <AppText variant="small" color="textMuted">
                This can take a few seconds.
              </AppText>
            </View>
          </Row>
        </Notice>
      ) : null}

      {error ? (
        <Notice>
          <AppText variant="label">{error.message}</AppText>
          {error.code === 'consent-required' ? (
            <Button variant="secondary" label="Review AI settings" onPress={() => router.push({ pathname: '/consent', params: { next: '/review' } })} />
          ) : null}
          {canRetry ? <Button variant="secondary" label="Try again" onPress={() => void retry()} /> : null}
          <Button variant="plain" label="Add food yourself" onPress={() => router.push('/search')} />
        </Notice>
      ) : null}

      {current.demo ? (
        <Notice>
          <AppText variant="label">Sample result</AppText>
          <AppText variant="small">The server has no AI key yet, so this is example data and not what is in your picture or text.</AppText>
        </Notice>
      ) : null}

      {undoItems && !busy ? (
        <Notice>
          <Row>
            <AppText variant="label" style={styles.grow}>
              Correction applied
            </AppText>
            <Button variant="plain" label="Undo" onPress={undo} />
          </Row>
        </Notice>
      ) : null}

      {clarification && !busy ? (
        <Card>
          <AppText variant="label">{clarification.question}</AppText>
          <ChipRow label={clarification.question}>
            {clarification.options.map((option) => (
              <Chip key={option} label={option} onPress={() => void revise(`${clarification.question} ${option}`)} />
            ))}
            <Chip label="Skip" onPress={dismissClarification} />
          </ChipRow>
        </Card>
      ) : null}
    </View>
  );
}

/** Tells screen reader users that the wait is over. Android reads the live region above by itself. */
function useAnnounceResult() {
  const { busy, error, draft } = useDraft((state) => state);
  const previous = useRef(busy);
  const count = draft.items.length;
  useEffect(() => {
    const finished = previous.current !== undefined && busy === undefined;
    const wasRevising = previous.current === 'revising';
    previous.current = busy;
    if (!finished) return;
    const isIos = process.env.EXPO_OS === 'ios';
    if (error) {
      if (isIos) AccessibilityInfo.announceForAccessibility(error.message);
    } else if (wasRevising) {
      if (isIos) AccessibilityInfo.announceForAccessibility('Correction applied');
    } else {
      AccessibilityInfo.announceForAccessibility(`${count} ${count === 1 ? 'food' : 'foods'} in this meal. Please check.`);
    }
  }, [busy, count, error]);
}

/** Corrections in plain words: "the rice was only half that", "it was turkey, not chicken". */
export function FixIt() {
  const router = useRouter();
  const { draft } = useServices();
  const isAllowed = hasAiConsent(useSettings());
  const isBusy = useDraft((state) => state.busy !== undefined);
  const [text, setText] = useState('');

  const apply = async () => {
    const instruction = text.trim();
    await draft.getState().revise(instruction);
    // Keep the words if it failed, so nothing has to be typed twice.
    if (!draft.getState().error) setText('');
  };

  return (
    <Card>
      <Field
        label="Something not right?"
        placeholder="“It was turkey, not chicken”"
        value={text}
        onChangeText={setText}
        maxLength={500}
        editable={!isBusy}
      />
      <Button
        variant="secondary"
        label="Fix it"
        disabled={!text.trim() || isBusy}
        onPress={() => (isAllowed ? void apply() : router.push({ pathname: '/consent', params: { next: '/review' } }))}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  status: { gap: space.lg },
  /** Takes back the gap the screen leaves between its children. */
  empty: { marginBottom: -space.lg },
  grow: { flex: 1 },
});
