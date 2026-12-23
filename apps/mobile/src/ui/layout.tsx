import { HeaderHeightContext } from 'expo-router/react-navigation';
import { use, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { AppText } from './text';
import { radius, space, TOUCH, useColors } from './theme';

interface ScreenProps {
  children: ReactNode;
  /** Stays visible below the scrolling content. */
  footer?: ReactNode;
  /** Set on screens without a navigation header. */
  insetTop?: boolean;
  /** Set on the screens of the tab bar. On Android they end above it, so the bottom is already clear. */
  inTabs?: boolean;
}

export function Screen({ children, footer, insetTop = false, inTabs = false }: ScreenProps) {
  const colors = useColors();
  const edges: Edge[] = ['left', 'right'];
  if (insetTop || inTabs) edges.push('top');
  if (!inTabs || Platform.OS === 'ios') edges.push('bottom');
  return (
    <SafeAreaView edges={edges} style={[styles.screen, { backgroundColor: colors.background }]}>
      <KeyboardSpace>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {children}
        </ScrollView>
        {footer ? <View style={[styles.footer, { borderTopColor: colors.border }]}>{footer}</View> : null}
      </KeyboardSpace>
    </SafeAreaView>
  );
}

/** Keeps its content above the keyboard, also below a navigation header, which the offset accounts for. */
export function KeyboardSpace({ children }: { children: ReactNode }) {
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={use(HeaderHeightContext) ?? 0} style={styles.screen}>
      {children}
    </KeyboardAvoidingView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  return <View style={[styles.card, { backgroundColor: colors.surface }, style]}>{children}</View>;
}

export function Notice({ children }: { children: ReactNode }) {
  const colors = useColors();
  return <View style={[styles.card, { backgroundColor: colors.primarySoft }]}>{children}</View>;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

/** A tappable list line with a title and optional details. */
export function ListRow({
  title,
  detail,
  leading,
  trailing,
  onPress,
  accessibilityHint,
}: {
  title: string;
  detail?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress: () => void;
  accessibilityHint?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail ? `${title}, ${detail}` : title}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={({ pressed }) => [styles.listRow, { opacity: pressed ? 0.6 : 1 }]}>
      {leading}
      <View style={styles.grow}>
        <AppText variant="label">{title}</AppText>
        {detail ? (
          <AppText variant="small" color="textMuted">
            {detail}
          </AppText>
        ) : null}
      </View>
      {trailing}
    </Pressable>
  );
}

export function ProgressBar({ value, color }: { value: number; color: string }) {
  const colors = useColors();
  const share = Math.min(Math.max(value, 0), 1);
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.track, { backgroundColor: colors.sunken }]}>
      <View style={[styles.fill, { width: `${share * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl },
  footer: { padding: space.lg, gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  card: { borderRadius: radius.md, padding: space.lg, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  listRow: { minHeight: TOUCH + 8, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  grow: { flex: 1, gap: 2 },
  track: { height: 8, borderRadius: radius.full, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.full },
});
