import { Fragment, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '@/ui/icon';
import { Divider, ListCard, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { space, TOUCH } from '@/ui/theme';
import { licenseName, packagesOn, paragraphsOf, type LicensedPackage } from './licenses';

const PACKAGES = packagesOn(process.env.EXPO_OS);

/** The licences of the open-source packages in the app. They ask that their text and their copyright notice come with it. */
export function LicensesScreen() {
  return (
    <Screen>
      <AppText color="textMuted" balanced>
        Platewise is built from these open-source packages. Tap one to read its license. Not every library inside them is listed.
      </AppText>
      <ListCard>
        {PACKAGES.map((entry) => (
          <PackageRow key={`${entry.name} ${entry.version}`} {...entry} />
        ))}
      </ListCard>
    </Screen>
  );
}

/** One package, with its licence folded away until it is asked for. With all of them open the page would be slow to come up. */
function PackageRow({ name, version, license, texts }: LicensedPackage) {
  const [isOpen, setIsOpen] = useState(false);
  const detail = `${licenseName(license)}, version ${version}`;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${detail}`}
        accessibilityHint={isOpen ? 'Closes the license' : 'Opens the license'}
        accessibilityState={{ expanded: isOpen }}
        onPress={() => setIsOpen(!isOpen)}
        style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}>
        <View style={styles.words}>
          <AppText variant="label">{name}</AppText>
          <AppText variant="small" color="textMuted" balanced>
            {detail}
          </AppText>
        </View>
        <Icon name={isOpen ? 'up' : 'down'} color="textMuted" size={18} />
      </Pressable>
      {isOpen ? (
        <View style={styles.texts}>
          {texts.map((text, index) => (
            <Fragment key={text}>
              {index > 0 ? <Divider /> : null}
              {paragraphsOf(text).map((paragraph) => (
                <AppText key={paragraph} variant="small" color="textMuted">
                  {paragraph}
                </AppText>
              ))}
            </Fragment>
          ))}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  /** Laid out like a `ListRow`, which cannot be opened and closed. */
  row: { minHeight: TOUCH + 16, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  words: { flex: 1, gap: 2 },
  texts: { gap: space.md, paddingTop: space.xs, paddingBottom: space.lg },
});
