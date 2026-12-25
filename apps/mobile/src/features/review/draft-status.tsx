import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import type { Answer, DraftState } from '@/features/draft/draft-store';
import { useServices } from '@/services/app-services';
import { Button, Chip, ChipRow } from '@/ui/controls';
import { formatCount } from '@/ui/format';
import { Card, IconTile, Notice, Row } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { space } from '@/ui/theme';

/** What the analysis is doing, what went wrong, and what it would like to know. */
export function DraftStatus({ state }: { state: DraftState }) {
  const router = useRouter();
  const { draft } = useServices();
  const { busy, error, canRetry, lastAnswer, draft: current } = state;
  const { retry, revise, undo, dismissClarification } = draft.getState();
  const { clarification } = current;
  const isEmpty = !busy && !error && !current.demo && !lastAnswer && !clarification;
  useAnnounceResult(state);
  // An empty view would still get the gap the screen leaves between its children.
  if (isEmpty) return null;
  const needsConsent = error?.code === 'consent-required';

  return (
    <View style={styles.status}>
      {busy ? (
        <Notice busy>
          <AppText variant="label">{busy === 'analyzing' ? 'Working out what this is…' : 'Applying your correction…'}</AppText>
          <AppText variant="small" color="textMuted">
            This can take a few seconds.
          </AppText>
        </Notice>
      ) : null}

      {error ? (
        <Notice tone="danger" icon="warning">
          <AppText variant="label">{error.message}</AppText>
          <View style={styles.actions}>
            {needsConsent ? (
              <Button
                variant="secondary"
                size="small"
                label="Review AI settings"
                onPress={() => router.navigate({ pathname: '/consent', params: { next: '/review' } })}
              />
            ) : null}
            {canRetry ? <Button variant="secondary" size="small" label="Try again" onPress={() => void retry()} /> : null}
            <View style={!needsConsent && !canRetry && styles.first}>
              <Button variant="plain" size="small" label="Search foods" onPress={() => router.navigate('/search')} />
            </View>
          </View>
        </Notice>
      ) : null}

      {current.demo ? (
        <Notice tone="neutral" icon="info">
          <AppText variant="label">Sample result</AppText>
          <AppText variant="small">The server has no AI key yet, so this is example data and not what is in your picture or text.</AppText>
        </Notice>
      ) : null}

      {lastAnswer && !busy ? (
        <Notice icon="check">
          <Row>
            {/* Below a correction that failed this is about the one before it. That can still be undone, without a connection too. */}
            <AppText variant="label" style={styles.grow}>
              {describe(lastAnswer) ?? (error?.during === 'revising' ? 'Earlier correction applied' : CORRECTED)}
            </AppText>
            <View style={styles.inline}>
              <Button variant="plain" size="small" label="Undo" onPress={undo} />
            </View>
          </Row>
        </Notice>
      ) : null}

      {clarification && !busy ? (
        <Card>
          <Row>
            <IconTile icon="ai" />
            <AppText variant="label" style={styles.grow}>
              {clarification.question}
            </AppText>
          </Row>
          <ChipRow label={clarification.question}>
            {clarification.options.map((option) => (
              <Chip key={option} label={option} onPress={() => void revise(`${clarification.question} ${option}`)} />
            ))}
            {/* Not a chip: it is the way out of the question, not one of its answers. */}
            <View style={styles.skip}>
              <Button variant="plain" size="small" label="Skip" onPress={dismissClarification} />
            </View>
          </ChipRow>
        </Card>
      ) : null}
    </View>
  );
}

const CORRECTED = 'Correction applied';
const countFoods = (count: number) => formatCount(count, 'food');

/** Nothing for a correction, which adds no foods. */
const describe = ({ added }: Answer) => (added === undefined ? undefined : `${countFoods(added)} added to your meal`);

/**
 * Tells screen reader users how the wait ended: the notices above appear without a sound. It is
 * said here on every phone, so the notices must not sit in a live region as well, which Android
 * would read out a second time.
 */
function useAnnounceResult({ busy, error, lastAnswer, draft }: DraftState) {
  const wait = useRef({ busy, error });
  const count = draft.items.length;
  useEffect(() => {
    const { busy: before, error: known } = wait.current;
    // An error that was there before the wait began is about something else.
    wait.current = { busy, error: before === undefined ? error : known };
    if (before === undefined || busy !== undefined) return;
    const wasRevising = before === 'revising';
    // The wait is also over when the store lets go of the meal. Nothing has arrived then, and nothing is said.
    if (error && error !== known) {
      AccessibilityInfo.announceForAccessibility(error.message);
    } else if (wasRevising) {
      if (lastAnswer) AccessibilityInfo.announceForAccessibility(CORRECTED);
    } else if (count > 0) {
      const news = (lastAnswer && describe(lastAnswer)) ?? `${countFoods(count)} in this meal`;
      AccessibilityInfo.announceForAccessibility(`${news}. Please check.`);
    }
  }, [busy, count, error, lastAnswer]);
}

const styles = StyleSheet.create({
  status: { gap: space.md },
  grow: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.xs },
  /** The button has no fill to line up with the message above it, so its words do. */
  first: { marginLeft: -space.lg },
  /** The button is taller than the line of text next to it. It takes the difference from the padding of the notice, which stays one line high. */
  inline: { marginVertical: -space.md },
  /** Centres the button on the line of chips, which are a little taller. */
  skip: { justifyContent: 'center' },
});
