import { useRouter } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';
import { useDialog } from '@/ui/dialog';
import { Icon, type IconName } from '@/ui/icon';
import { Card, Divider, IconTile, ListCard, ListRow, Row, Screen, Section, SmallPrint } from '@/ui/layout';
import { SYMBOL_FONT } from '@/ui/symbol-font';
import { AppText } from '@/ui/text';
import { space } from '@/ui/theme';

/** The way from a picture to a number, in the order it happens. */
const STEPS: readonly { icon: IconName; text: string }[] = [
  { icon: 'ai', text: 'AI names the foods and judges how much there is.' },
  { icon: 'search', text: 'The calories then come from a food database, or from the label if one is visible.' },
  { icon: 'info', text: 'Each item shows its source, and says so when no database match was found.' },
];

/** The first three carry the icon of the feature they feed: search uses the USDA values, the scanner Open Food Facts, the daily target the formula. */
const LINKS: readonly { icon: IconName; title: string; detail: string; url: string }[] = [
  { icon: 'search', title: 'USDA FoodData Central', detail: 'Food values, public domain', url: 'https://fdc.nal.usda.gov/' },
  { icon: 'barcode', title: 'Open Food Facts', detail: 'Packaged products, Open Database License (ODbL)', url: 'https://world.openfoodfacts.org/' },
  { icon: 'target', title: 'Mifflin-St Jeor formula', detail: 'Suggests a daily target, published in 1990', url: 'https://pubmed.ncbi.nlm.nih.gov/2305711/' },
  { icon: 'heart', title: 'Find a Helpline', detail: 'Free, confidential support near you', url: 'https://findahelpline.com/' },
];

export function AboutScreen() {
  const router = useRouter();
  const showDialog = useDialog();
  const open = (url: string) => void Linking.openURL(url).catch(() => showDialog({ title: 'The page could not be opened', message: url }));
  return (
    <Screen>
      <Section title="How an estimate is made">
        <Card style={styles.reading}>
          <View style={styles.steps}>
            {STEPS.map(({ icon, text }) => (
              <Row key={text}>
                <IconTile icon={icon} />
                <AppText balanced style={styles.grow}>
                  {text}
                </AppText>
              </Row>
            ))}
          </View>
          <Divider />
          <View style={styles.statement}>
            <AppText variant="lead" balanced>
              The range shows how unsure the amount is.
            </AppText>
            <AppText balanced>
              A picture can’t show weight, hidden oil or what is inside a sauce, so the true value can lie outside it. Correcting the amount
              helps most.
            </AppText>
          </View>
        </Card>
      </Section>

      <Section title="Please note">
        <Card style={styles.reading}>
          <View style={styles.statement}>
            <AppText variant="lead" balanced>
              Platewise gives estimates, not medical advice.
            </AppText>
            <AppText balanced>
              Don’t use it to dose insulin or to check for allergens. Talk to a doctor or dietitian about a health condition, pregnancy or a
              big change in how you eat.
            </AppText>
          </View>
          <AppText balanced>
            If counting starts to feel stressful, you can hide the numbers in Settings, or stop. Support is linked below.
          </AppText>
        </Card>
      </Section>

      <Section
        title="Sources and support"
        footnote="Barcode numbers are looked up directly at Open Food Facts. Its entries are written by volunteers and can be wrong.">
        <ListCard>
          {LINKS.map(({ icon, title, detail, url }) => (
            <ListRow
              key={url}
              title={title}
              detail={detail}
              leading={<IconTile icon={icon} />}
              trailing={<Icon name="external" color="textMuted" size={18} />}
              role="link"
              accessibilityHint="Opens in your browser"
              onPress={() => open(url)}
            />
          ))}
        </ListCard>
      </Section>

      <ListCard>
        <ListRow
          title="Privacy"
          detail="What stays on your phone and what is sent"
          leading={<IconTile icon="privacy" />}
          chevron
          onPress={() => router.navigate('/privacy')}
        />
      </ListCard>

      <SmallPrint>
        Typefaces: Instrument Serif and Instrument Sans, SIL Open Font License.
        {/* An iPhone brings its own symbols. */}
        {SYMBOL_FONT ? ' Symbols: Material Symbols, Apache License 2.0.' : ''}
      </SmallPrint>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Text to read, not rows to scan: the blocks of a card stand a little further apart than in a list.
  reading: { gap: space.lg },
  steps: { gap: space.lg },
  grow: { flex: 1 },
  // The sentence that matters most, and what follows from it right below.
  statement: { gap: space.xs },
});
