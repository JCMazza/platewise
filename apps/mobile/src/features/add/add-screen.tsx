import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useRecentMeals, useSettings } from '@/data/queries';
import { hasAiConsent } from '@/data/settings-repository';
import { useImportMedia } from '@/features/capture/use-import-media';
import { DraftRow, useAppearsUnseen } from '@/features/draft/draft-row';
import { draftTitle } from '@/features/draft/draft-store';
import { useDraft } from '@/services/app-services';
import { pressedStyle } from '@/ui/controls';
import { Icon, type IconName } from '@/ui/icon';
import { Card, IconTile, LegalNote, ListCard, ListRow, Screen, Section } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { radius, space, useColors } from '@/ui/theme';
import { useSideBySide } from '@/ui/use-side-by-side';
import { LogAgainRow } from './log-again-row';
import { useAfterConsent, useAiGate } from './use-ai-gate';

/** The icon of the featured tile, a size up from the icon tiles of the UI kit. */
const ICON_SQUARE = 48;
const ICON_SIZE = 26;

/** Every way to log food on one screen: the ones that use AI as tiles, led by the camera, and the ones that never do as a list. */
export function AddScreen() {
  const router = useRouter();
  const openWithAi = useAiGate();
  const { importMedia, isImporting } = useImportMedia();
  const isAiAllowed = hasAiConsent(useSettings());
  const { data: recent = [] } = useRecentMeals();
  const sideBySide = useSideBySide();

  useAfterConsent('import', () => void importMedia());

  return (
    <Screen>
      <MealToAddTo />
      <Section title="With AI" footnote={isAiAllowed ? undefined : 'AI is off until you allow it. You are asked\u00a0first.'}>
        <View style={styles.tiles}>
          <FeaturedTile icon="camera" title="Photo or short video" detail="Point the camera at your food" onPress={() => openWithAi('/capture')} />
          <View style={sideBySide ? styles.tileRow : styles.tiles}>
            <Tile
              icon="image"
              title="Import a screenshot, photo or video"
              detail="Delivery orders, menus, recipes and labels work too"
              busy={isImporting}
              style={sideBySide ? styles.half : undefined}
              onPress={() => (isAiAllowed ? void importMedia() : openWithAi('/add', 'import'))}
            />
            <Tile
              icon="describe"
              title="Describe it"
              detail="“Two eggs on toast with butter”"
              style={sideBySide ? styles.half : undefined}
              onPress={() => openWithAi('/describe')}
            />
          </View>
        </View>
      </Section>

      {/* A list, not tiles: three in a row would leave each about 75 dp for its words on a small phone. */}
      <Section title="Without AI">
        <ListCard>
          <ListRow title="Scan a barcode" detail="Free, always" leading={<IconTile icon="barcode" />} chevron onPress={() => router.navigate('/barcode')} />
          <ListRow title="Search foods" detail="Works offline" leading={<IconTile icon="search" />} chevron onPress={() => router.navigate('/search')} />
          <ListRow
            title="Enter it yourself"
            detail="Type a name and the values you know"
            leading={<IconTile icon="manual" />}
            chevron
            onPress={() => router.navigate('/quick-add')}
          />
        </ListCard>
      </Section>

      {recent.length > 0 ? (
        <Section title="Log again">
          <ListCard>
            {recent.map((meal) => (
              <LogAgainRow key={meal.id} meal={meal} />
            ))}
          </ListCard>
        </Section>
      ) : null}

      <LegalNote link="Privacy" onPress={() => router.navigate('/privacy')}>
        Photos and text you send for analysis go to the Platewise server and to Anthropic. Your diary is stored on this phone.
      </LegalNote>
    </Screen>
  );
}

/** Says that the next food goes into a meal that is on the check screen already. Nothing else here would tell. */
function MealToAddTo() {
  // While the meal is on its way into the diary or out of it, what is picked next may well be the first food of another one.
  const isWanted = useDraft(({ draft, leaving }) => draft.items.length > 0 && !leaving);
  const isThere = useAppearsUnseen(isWanted);
  const title = useDraft(({ draft }) => (draft.mealId ? 'Adding to a saved meal' : 'Adding to your meal'));
  const name = useDraft(({ draft }) => draftTitle(draft));
  return isThere ? <DraftRow title={title} detail={name} lines={1} accessibilityHint="Opens the meal" /> : null;
}

interface Way {
  icon: IconName;
  title: string;
  detail: string;
  onPress: () => void;
}

/** The camera is the quickest way to log, so its tile is the one thing on this screen that stands out. */
function FeaturedTile({ icon, title, detail, onPress }: Way) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${detail}`} onPress={onPress} style={({ pressed }) => pressedStyle(pressed)}>
      <LinearGradient colors={[colors.hero, colors.heroEnd]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.featured}>
        <View style={[styles.featuredIcon, { backgroundColor: colors.heroTrack }]}>
          <Icon name={icon} color="onHero" size={ICON_SIZE} />
        </View>
        <View style={styles.tileText}>
          {/* The name of a button, not a heading of the screen. */}
          <AppText variant="heading" color="onHero" accessibilityRole="text">
            {title}
          </AppText>
          <AppText variant="small" color="onHeroMuted">
            {detail}
          </AppText>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

function Tile({ icon, title, detail, busy = false, onPress, style }: Way & { busy?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${detail}`}
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [style, pressedStyle(pressed)]}>
      <Card style={styles.tileCard}>
        <IconTile icon={icon} busy={busy} />
        <View style={styles.tileText}>
          <AppText variant="label">{title}</AppText>
          <AppText variant="small" color="textMuted">
            {detail}
          </AppText>
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The three tiles stand equally far apart, across and down.
  tiles: { gap: space.md },
  tileRow: { flexDirection: 'row', gap: space.md },
  half: { flex: 1 },
  featured: { gap: space.lg, borderRadius: radius.lg, padding: space.screen, overflow: 'hidden' },
  featuredIcon: { width: ICON_SQUARE, height: ICON_SQUARE, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  // In a row the shorter tile grows to the height of the taller one.
  tileCard: { flexGrow: 1, padding: space.lg },
  tileText: { gap: space.xs },
});
