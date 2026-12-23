import { Linking } from 'react-native';
import { Card, ListRow, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';

const LINKS = [
  { title: 'USDA FoodData Central', detail: 'Food values, public domain', url: 'https://fdc.nal.usda.gov/' },
  { title: 'Open Food Facts', detail: 'Packaged products, Open Database Licence (ODbL)', url: 'https://world.openfoodfacts.org/' },
  { title: 'Find a Helpline', detail: 'Free, confidential support near you', url: 'https://findahelpline.com/' },
] as const;

export function AboutScreen() {
  return (
    <Screen>
      <Card>
        <AppText variant="heading">How an estimate is made</AppText>
        <AppText>
          AI names the foods and judges how much there is. The calories then come from a food database, or from the label if one is visible.
          Each item shows its source, and says so when no database match was found.
        </AppText>
        <AppText>
          The range shows how unsure the amount is. A picture can’t show weight, hidden oil or what is inside a sauce, so the true value can lie
          outside it. Correcting the amount helps most.
        </AppText>
      </Card>
      <Card>
        <AppText variant="heading">Please note</AppText>
        <AppText>
          Platewise gives estimates, not medical advice. Don’t use it to dose insulin or to check for allergens. Talk to a doctor or dietitian
          about a health condition, pregnancy or a big change in how you eat.
        </AppText>
        <AppText>If counting starts to feel stressful, you can hide the numbers in Settings, or stop. Support is linked below.</AppText>
      </Card>
      <Card>
        <AppText variant="heading">Sources and support</AppText>
        {LINKS.map(({ title, detail, url }) => (
          <ListRow key={url} title={title} detail={detail} accessibilityHint="Opens in your browser" onPress={() => void Linking.openURL(url)} />
        ))}
        <AppText variant="small" color="textMuted">
          Barcode numbers are looked up directly at Open Food Facts. Its entries are written by volunteers and can be wrong.
        </AppText>
      </Card>
    </Screen>
  );
}
