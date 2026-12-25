import { toDay } from '@platewise/core';
import { LinearGradient } from 'expo-linear-gradient';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useDiaryDay } from '@/features/diary/diary-day';
import { useStartLogging } from '@/features/draft/use-start-logging';
import { haptic } from '@/ui/haptics';
import { Icon, type IconName } from '@/ui/icon';
import { AppText } from '@/ui/text';
import { fonts, radius, space, useColors, useShadows } from '@/ui/theme';

const TABS: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'Diary', icon: 'diary' },
  trends: { label: 'Trends', icon: 'trends' },
  settings: { label: 'Settings', icon: 'settings' },
};
const HEIGHT = 64;
/** How wide the edge around the tab you are on is. */
const EDGE = 1.5;
/** How far the words in the bar grow with the text size of the phone. */
const LABEL_LIMIT = 1.2;
/** A phone narrower than this needs the bar to reach further out than the page does. */
const NARROW = 360;
/** The narrowest phone with room for the longest word in a third of the bar, clear of the round edge. Larger words need a wider one. */
const ROOM_FOR_THIRDS = 345;
/** How far above the bar the page begins to fade. A page leaves more room than that below its last line. */
const FADE = 20;

/** The three places of the app, and next to them the one action that is always within reach: logging food. */
export function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const colors = useColors();
  const shadows = useShadows();
  const { pickedDay, stepTo } = useDiaryDay();
  const startLogging = useStartLogging();
  const { width, fontScale } = useWindowDimensions();
  const hasThirds = width >= ROOM_FOR_THIRDS * Math.min(fontScale, LABEL_LIMIT);
  const isOnDiary = state.routes[state.index]?.name === 'index';

  return (
    <View style={[styles.bar, width < NARROW && styles.barFarOut, { backgroundColor: colors.background, paddingBottom: Math.max(insets.bottom, space.md) }]}>
      {/* A page ends where the bar begins, often in the middle of a line, so it fades out before. The fade reaches
          out of the bar over the page: the navigator draws the bar after the pages, and none of the views around
          them clips. It is the first thing in the bar, so the shadows of the others fall on it. */}
      <LinearGradient
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        // From the colour of the page itself. `transparent` is black without opacity, which some phones show as a grey veil.
        colors={[`${colors.background}00`, colors.background]}
        style={styles.fade}
      />
      <View accessibilityRole="tablist" style={[styles.tabs, { backgroundColor: colors.surface, borderColor: colors.border }, shadows.floating]}>
        {state.routes.map((route, index) => {
          const tab = TABS[route.name];
          if (!tab) return null;
          const isFocused = state.index === index;
          return (
            <Pressable
              key={route.key}
              accessibilityRole={process.env.EXPO_OS === 'ios' ? 'button' : 'tab'}
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: isFocused }}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (event.defaultPrevented) return;
                if (isFocused) {
                  // Pressing the tab you are on takes you back to its start: for the diary, today.
                  if (route.name === 'index' && pickedDay) stepTo(toDay(new Date()));
                  return;
                }
                haptic.select();
                navigateToTab(route.key);
              }}
              style={({ pressed }) => [
                styles.tab,
                hasThirds ? styles.third : styles.ownWidth,
                // The soft fill is close to the bar, and the green ink to the grey of the other tabs, so an edge marks the tab you are on.
                isFocused && { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                { opacity: pressed ? 0.7 : 1 },
              ]}>
              <Icon name={tab.icon} color={isFocused ? 'primary' : 'textMuted'} size={22} />
              <AppText variant="small" color={isFocused ? 'primary' : 'textMuted'} numberOfLines={1} maxFontSizeMultiplier={LABEL_LIMIT} style={styles.label}>
                {tab.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Log food"
        accessibilityHint="Opens the ways to add a meal"
        onPress={() => {
          haptic.tap();
          // Away from the diary nobody is looking at a day, so the meal belongs to today.
          startLogging(isOnDiary ? pickedDay : undefined);
        }}
        style={({ pressed }) => [styles.log, { backgroundColor: colors.primary, transform: [{ scale: pressed ? 0.95 : 1 }] }, shadows.floating]}>
        <Icon name="add" color="onPrimary" size={28} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.screen, paddingTop: space.sm },
  barFarOut: { gap: space.sm, paddingHorizontal: space.md },
  fade: { position: 'absolute', top: -FADE, left: 0, right: 0, height: FADE },
  tabs: { flex: 1, height: HEIGHT, flexDirection: 'row', gap: space.xs, padding: 6, borderRadius: radius.full, borderWidth: StyleSheet.hairlineWidth },
  // Every tab has the edge and only the one you are on shows it, so nothing moves when the tab changes.
  tab: { alignItems: 'center', justifyContent: 'center', gap: 1, borderRadius: radius.full, borderWidth: EDGE, borderColor: 'transparent' },
  third: { flex: 1 },
  /** As wide as its word, and an equal part of what is left: every word has the same room beside it. */
  ownWidth: { flexGrow: 1, flexShrink: 1 },
  label: { fontSize: 12, lineHeight: 15, fontFamily: fonts.semibold },
  log: { width: HEIGHT, height: HEIGHT, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
});
