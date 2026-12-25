import { Linking, StyleSheet, View } from 'react-native';
import { useDialog } from '@/ui/dialog';
import { Icon } from '@/ui/icon';
import { IconTile, ListCard, ListRow, Notice, Screen, SmallPrint } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { space } from '@/ui/theme';
import { PRIVACY_POLICY, PRIVACY_SUMMARY, PRIVACY_UPDATED, PROJECT_URL, type PrivacySection } from './privacy-policy';

/** About 60 characters of body text to a line. On a tablet, lines as wide as the screen would be tiring to read. */
const MEASURE = 560;
/** Up to this many characters a paragraph takes about four lines on a phone. Below so few, a word alone on the last line stands out. */
const SHORT_PARAGRAPH = 210;

/** The privacy notes in full. Open to everyone, also before the age question. */
export function PrivacyScreen() {
  const showDialog = useDialog();
  // A phone without a browser cannot follow the link. The address is then shown, to be typed in elsewhere.
  const openProjectPage = () => void Linking.openURL(PROJECT_URL).catch(() => showDialog({ title: 'The page could not be opened', message: PROJECT_URL }));
  return (
    <Screen>
      <View style={styles.page}>
        {/* The header above already carries the title of the screen. */}
        <AppText color="textMuted">Last updated {PRIVACY_UPDATED}</AppText>
        <Notice tone="info" icon="privacy">
          <AppText variant="label">In short</AppText>
          {PRIVACY_SUMMARY.map((point) => (
            <AppText key={point} balanced>
              {point}
            </AppText>
          ))}
        </Notice>
        <View style={styles.sections}>
          {PRIVACY_POLICY.map((section) => (
            <PolicySection key={section.title} {...section} />
          ))}
        </View>
        <ListCard>
          <ListRow
            title="Project page"
            detail="Questions and source code"
            role="link"
            accessibilityHint="Opens in your browser"
            leading={<IconTile icon="info" />}
            trailing={<Icon name="external" color="textMuted" size={18} />}
            onPress={openProjectPage}
          />
        </ListCard>
        <SmallPrint>Platewise gives estimates, not medical advice.</SmallPrint>
      </View>
    </Screen>
  );
}

/** Plain text on the page, like a printed notice: a card around every section would make thirteen boxes. */
function PolicySection({ title, paragraphs }: PrivacySection) {
  return (
    <View style={styles.section}>
      <AppText variant="heading">{title}</AppText>
      {paragraphs.map((paragraph) => (
        <AppText key={paragraph} balanced={paragraph.length <= SHORT_PARAGRAPH}>
          {paragraph}
        </AppText>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: MEASURE, alignSelf: 'center', gap: space.xl },
  sections: { gap: space.xxl },
  section: { gap: space.md },
});
