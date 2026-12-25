import { HeaderHeightContext } from 'expo-router/react-navigation';
import { Children, use, type ReactNode, type RefObject } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, StyleSheet, View, type ScrollViewInstance, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from './icon';
import { PageScroll } from './page-scroll';
import { AppText } from './text';
import { ringProgress } from './progress-ring';
import { BAR, MAX_CONTENT_WIDTH, radius, space, TOUCH, useColors, useShadows, type Colors } from './theme';

interface ScreenProps {
  children: ReactNode;
  /** Stays visible below the scrolling content. */
  footer?: ReactNode;
  /** Set on screens without a navigation header. */
  insetTop?: boolean;
  /** Set on the screens of the tab bar, which end above it. */
  inTabs?: boolean;
  /** For a long screen that has to bring its user back to something, such as news at its top. */
  scrollRef?: RefObject<ScrollViewInstance | null>;
}

export function Screen({ children, footer, insetTop = false, inTabs = false, scrollRef }: ScreenProps) {
  const colors = useColors();
  // Not from a `SafeAreaView`. That one learns how high the edges are after it was drawn once, so a page would show up under
  // the clock and then drop.
  const { top, right, bottom, left } = useSafeAreaInsets();
  // A page with nothing below it runs on behind the bar at the lower edge of the phone. It would otherwise be cut off in
  // a hard line just above that bar. Its end still comes to stand clear of it.
  const reachesEdge = !inTabs && !footer;
  const edges = { paddingTop: insetTop || inTabs ? top : 0, paddingRight: right, paddingBottom: footer ? bottom : 0, paddingLeft: left };
  return (
    <View style={[styles.screen, edges, { backgroundColor: colors.background }]}>
      <KeyboardSpace>
        <PageScroll
          scrollRef={scrollRef}
          style={[
            styles.content,
            styles.column,
            inTabs && styles.contentInTabs,
            reachesEdge && { paddingBottom: styles.content.paddingBottom + bottom },
          ]}>
          {children}
        </PageScroll>
        {footer ? (
          <View style={[styles.footerBar, { borderTopColor: colors.border, backgroundColor: colors.background }]}>
            <View style={[styles.footer, styles.column]}>{footer}</View>
          </View>
        ) : null}
      </KeyboardSpace>
    </View>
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

/** The large title of a screen without a navigation header, with room for a line below and actions beside it. */
export function ScreenTitle({ title, subtitle, trailing }: { title: string; subtitle?: string; trailing?: ReactNode }) {
  return (
    <View style={styles.screenTitle}>
      <View style={styles.grow}>
        <AppText variant="title">{title}</AppText>
        {subtitle ? <AppText color="textMuted">{subtitle}</AppText> : null}
      </View>
      {trailing}
    </View>
  );
}

/** A named group of cards or rows, with room for a line of small print below it. What stands beside the name goes below it where both do not fit. */
export function Section({ title, trailing, footnote, children }: { title: string; trailing?: ReactNode; footnote?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <AppText variant="overline" color="textMuted" style={styles.sectionTitle}>
          {title}
        </AppText>
        {trailing}
      </View>
      {children}
      {footnote ? (
        <AppText variant="small" color="textMuted" balanced style={styles.footnote}>
          {footnote}
        </AppText>
      ) : null}
    </View>
  );
}

/** `tint` is for the one card a screen wants noticed, such as a suggestion. */
export function Card({ children, tone = 'plain', style }: { children: ReactNode; tone?: 'plain' | 'tint'; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  const shadows = useShadows();
  const fill = tone === 'tint' ? { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft } : { backgroundColor: colors.surface, borderColor: colors.border };
  return <View style={[styles.card, fill, tone === 'plain' && shadows.card, style]}>{children}</View>;
}

/** A card of rows with a line between each two. Rows that render nothing must be left out by the caller. */
export function ListCard({ children }: { children: ReactNode }) {
  const colors = useColors();
  return (
    <Card style={styles.listCard}>
      {Children.toArray(children).map((row, index) => (
        // The rows of a list card do not change order, so their place is a safe key.
        // The line is the edge of a row. As a view of its own, no higher than itself, it is lost where a row ends between two pixels.
        <View key={index} style={index > 0 && [styles.line, { borderColor: colors.border }]}>
          {row}
        </View>
      ))}
    </Card>
  );
}

/** A line between two parts of a card. */
export function Divider() {
  const colors = useColors();
  return <View style={[styles.divider, { borderColor: colors.border }]} />;
}

const NOTICE_TONES = {
  info: { background: 'primarySoft', icon: 'primary' },
  neutral: { background: 'sunken', icon: 'textMuted' },
  danger: { background: 'dangerSoft', icon: 'danger' },
} as const satisfies Record<string, { background: keyof Colors; icon: keyof Colors }>;

/** Something the user should know right now. `danger` is for failures only, never for food or numbers. */
export function Notice({
  children,
  tone = 'info',
  icon,
  busy = false,
}: {
  children: ReactNode;
  tone?: keyof typeof NOTICE_TONES;
  icon?: IconName;
  /** Shows a spinner instead of the icon. */
  busy?: boolean;
}) {
  const colors = useColors();
  const { background, icon: ink } = NOTICE_TONES[tone];
  return (
    <View style={[styles.notice, { backgroundColor: colors[background] }]}>
      {icon || busy ? (
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.noticeMark}>
          {/* A line without words, level with the first one of the notice. It grows with the text size as that does, and the icon stays in its middle. */}
          <AppText variant="label"> </AppText>
          <View style={styles.middle}>{busy ? <ActivityIndicator color={colors[ink]} /> : icon ? <Icon name={icon} color={ink} size={MARK} /> : null}</View>
        </View>
      ) : null}
      <View style={styles.noticeBody}>{children}</View>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

/** An icon on a tinted square, in front of a row or on top of a tile. */
export function IconTile({
  icon,
  tone = 'primary',
  size = 40,
  busy = false,
}: {
  icon: IconName;
  tone?: 'primary' | 'neutral' | 'danger';
  size?: number;
  /** Shows a spinner instead of the icon. */
  busy?: boolean;
}) {
  const colors = useColors();
  const background = { primary: colors.primarySoft, neutral: colors.sunken, danger: colors.dangerSoft }[tone];
  const foreground = ({ primary: 'primary', neutral: 'textMuted', danger: 'danger' } as const)[tone];
  return (
    <View style={[styles.iconTile, { width: size, height: size, borderRadius: size * 0.3, backgroundColor: background }]}>
      {busy ? <ActivityIndicator color={colors[foreground]} /> : <Icon name={icon} color={foreground} size={Math.round(size * 0.52)} />}
    </View>
  );
}

/** A tappable list line with a title and optional details. */
export function ListRow({
  title,
  detail,
  value,
  leading,
  trailing,
  chevron = false,
  tone = 'default',
  role = 'button',
  busy = false,
  disabled = false,
  onPress,
  accessibilityHint,
}: {
  title: string;
  detail?: string;
  /** A short fact at the end of the row, such as an amount. It goes below the title where both do not fit on one line. */
  value?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** Set when the row opens another screen. */
  chevron?: boolean;
  tone?: 'default' | 'danger';
  /** `link` is for a row that leaves the app for a web page. */
  role?: 'button' | 'link';
  /** While its work is running the row shows a spinner and takes no more taps. */
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
  accessibilityHint?: string;
}) {
  const colors = useColors();
  const inactive = disabled || busy;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={[title, detail, value].filter(Boolean).join(', ')}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ busy, disabled: inactive }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [styles.listRow, { opacity: disabled ? 0.45 : pressed ? 0.6 : 1 }]}>
      {leading}
      <View style={styles.rowWords}>
        <View style={styles.rowTitle}>
          <AppText variant="label" color={tone === 'danger' ? 'danger' : 'text'}>
            {title}
          </AppText>
          {detail ? (
            <AppText variant="small" color="textMuted" balanced>
              {detail}
            </AppText>
          ) : null}
        </View>
        {value ? (
          <AppText variant="value" color="textMuted">
            {value}
          </AppText>
        ) : null}
      </View>
      {busy ? <ActivityIndicator color={colors.textMuted} /> : trailing}
      {chevron && !busy ? <Icon name="forward" color="textMuted" size={18} /> : null}
    </Pressable>
  );
}

/** A short status word on a tinted pill. */
export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'primary' }) {
  const colors = useColors();
  return (
    <View style={[styles.badge, { backgroundColor: tone === 'primary' ? colors.primarySoft : colors.sunken }]}>
      <AppText variant="small" color={tone === 'primary' ? 'primary' : 'textMuted'} style={styles.badgeLabel}>
        {label}
      </AppText>
    </View>
  );
}

/** What a screen shows when there is nothing yet, with the way forward. */
export function EmptyState({ icon, title, text, children }: { icon: IconName; title: string; text?: string; children?: ReactNode }) {
  return (
    <Card style={styles.empty}>
      <IconTile icon={icon} size={56} />
      <View style={styles.emptyText}>
        <AppText variant="heading" balanced style={styles.centered}>
          {title}
        </AppText>
        {text ? (
          <AppText color="textMuted" balanced style={styles.centered}>
            {text}
          </AppText>
        ) : null}
      </View>
      {children}
    </Card>
  );
}

/**
 * Small print with one link, for the notes about privacy and estimates. The whole note is the
 * link: a single underlined word would be too small a target for a finger.
 */
export function LegalNote({ children, link, onPress }: { children: ReactNode; link: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={({ pressed }) => [styles.legal, { opacity: pressed ? 0.6 : 1 }]}>
      <AppText variant="small" color="textMuted" balanced style={styles.centered}>
        {children}{' '}
        <AppText variant="small" color="primary" style={styles.link}>
          {link}
        </AppText>
      </AppText>
    </Pressable>
  );
}

/** A quiet, centred line at the end of a screen: a version, a credit, a caveat. */
export function SmallPrint({ children }: { children: ReactNode }) {
  return (
    <AppText variant="small" color="textMuted" balanced style={styles.centered}>
      {children}
    </AppText>
  );
}

/**
 * A share of a goal as a bar. Like the ring it never passes full, and a share that is not a number draws nothing. The
 * smallest share is a dot: drawn to scale it would be a hair at the end of the track.
 */
export function ProgressBar({ value, color, track }: { value: number; color: string; track?: string }) {
  const colors = useColors();
  const share = ringProgress(value);
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.track, { backgroundColor: track ?? colors.sunken }]}>
      <View style={[styles.fill, share > 0 && styles.started, { width: `${share * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

/** How wide the icon of a notice is. */
const MARK = 20;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: space.screen, paddingTop: space.md, paddingBottom: space.xxl, gap: space.lg },
  contentInTabs: { paddingTop: space.lg },
  column: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  footerBar: { borderTopWidth: StyleSheet.hairlineWidth },
  footer: { paddingHorizontal: space.screen, paddingVertical: space.md, gap: space.sm },
  footnote: { paddingHorizontal: space.xs },
  screenTitle: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingBottom: space.xs },
  section: { gap: space.sm, paddingTop: space.sm },
  sectionHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    columnGap: space.md,
    paddingHorizontal: space.xs,
    minHeight: 20,
  },
  /** Without `flexShrink`, for the same reason as the title of a row. */
  sectionTitle: { flexGrow: 1 },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.screen, gap: space.md },
  listCard: { paddingVertical: space.xs, gap: 0 },
  /** The edge of a view that is higher than the line, as in a list card, but takes up no more room than the line. */
  divider: { height: 1, marginBottom: StyleSheet.hairlineWidth - 1, borderTopWidth: StyleSheet.hairlineWidth },
  line: { borderTopWidth: StyleSheet.hairlineWidth },
  notice: { flexDirection: 'row', alignItems: 'baseline', gap: space.md, borderRadius: radius.md, padding: space.lg },
  noticeMark: { width: MARK },
  middle: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  noticeBody: { flex: 1, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  iconTile: { alignItems: 'center', justifyContent: 'center' },
  listRow: { minHeight: TOUCH + 16, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  rowWords: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.md, rowGap: 2 },
  // As wide as its own words, so that what stands beside it goes onto the next line when there is no room for both. If it could
  // also shrink, it would count as having no width of its own: it would get what the other leaves, and break in the middle of a word.
  rowTitle: { flexGrow: 1, gap: 2 },
  grow: { flex: 1, gap: 2 },
  badge: { alignSelf: 'flex-start', borderRadius: radius.full, paddingHorizontal: space.sm + 2, paddingVertical: 3 },
  badgeLabel: { fontSize: 12, lineHeight: 16 },
  empty: { alignItems: 'center', paddingVertical: space.xxl, gap: space.lg },
  emptyText: { gap: space.xs, alignSelf: 'stretch' },
  centered: { textAlign: 'center' },
  legal: { minHeight: TOUCH, justifyContent: 'center' },
  link: { textDecorationLine: 'underline' },
  track: { height: BAR, borderRadius: radius.full, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.full },
  started: { minWidth: BAR },
});
