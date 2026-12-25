import { useIsFocused, useNavigation, type NativeStackNavigationProp } from 'expo-router';
import type { ParamListBase } from 'expo-router/react-navigation';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { pressedStyle } from '@/ui/controls';
import { Icon } from '@/ui/icon';
import { AppText } from '@/ui/text';
import { radius, space, useColors } from '@/ui/theme';
import { useOpenDraft } from './use-replace-draft';

type StackNavigation = NativeStackNavigationProp<ParamListBase>;

/**
 * The way back to the meal on the check screen, for the top of a page: a notice that is a button as a whole. Its second line can
 * have the name of the meal in it, which may be of any length, so it can be cut off after a number of `lines`.
 */
export function DraftRow({ title, detail, lines, accessibilityHint }: { title: string; detail: string; lines?: number; accessibilityHint?: string }) {
  const colors = useColors();
  const openDraft = useOpenDraft();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${detail}`}
      accessibilityHint={accessibilityHint}
      onPress={openDraft}
      style={({ pressed }) => [styles.row, { backgroundColor: colors.primarySoft }, pressedStyle(pressed)]}>
      <Icon name="history" color="primary" size={20} />
      <View style={styles.words}>
        <AppText variant="label">{title}</AppText>
        <AppText variant="small" color="textMuted" balanced numberOfLines={lines}>
          {detail}
        </AppText>
      </View>
      <Icon name="forward" color="textMuted" size={18} />
    </Pressable>
  );
}

/**
 * Whether a row like the one above is there. It comes only while nobody sees the page. A meal that is started on the page is on
 * its way to the check screen, and a row at once would push everything down under the finger, just before that screen covers it.
 * So the row waits until the page is out of sight, and is in place when the page comes back into view. It goes at once.
 */
export function useAppearsUnseen(isWanted: boolean, { inTabs = false }: { inTabs?: boolean } = {}): boolean {
  const navigation = useNavigation<StackNavigation>();
  const isFocused = useIsFocused();
  const [before, setBefore] = useState({ isFocused, isCovered: false, isThere: isWanted });
  const isCovered = before.isCovered && !isFocused;
  const isBack = isFocused && !before.isFocused;
  const isThere = isWanted && (before.isThere || isCovered || isBack);
  if (isFocused !== before.isFocused || isCovered !== before.isCovered || isThere !== before.isThere) setBefore({ isFocused, isCovered, isThere });

  // On an iPhone a page is in view again while somebody swipes back to it, and gets the focus only at the end of the swipe.
  useEffect(() => {
    // A page of the tab bar lies on the stack together with the other tabs, and is covered together with them.
    const onStack = inTabs ? navigation.getParent<StackNavigation | undefined>() : navigation;
    return onStack?.addListener('transitionEnd', ({ data }) => {
      if (data.closing) setBefore((now) => ({ ...now, isCovered: true }));
    });
  }, [inTabs, navigation]);
  return isThere;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.md, padding: space.lg },
  words: { flex: 1, gap: 2 },
});
