import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { StyleSheet, Text, View } from 'react-native';
import { SYMBOL_FONT } from './symbol-font';
import { useColors, type Colors } from './theme';

/** Each icon by its name on an iPhone, its name on Android, and the character that is that symbol in the font for Android. */
export const ICONS = {
  add: { ios: 'plus', android: 'add', glyph: 0xe145 },
  ai: { ios: 'sparkles', android: 'auto_awesome', glyph: 0xe65f },
  back: { ios: 'chevron.left', android: 'chevron_left', glyph: 0xe5cb },
  barcode: { ios: 'barcode.viewfinder', android: 'barcode_scanner', glyph: 0xe70c },
  book: { ios: 'book', android: 'menu_book', glyph: 0xea19 },
  calendar: { ios: 'calendar', android: 'calendar_today', glyph: 0xe935 },
  camera: { ios: 'camera', android: 'photo_camera', glyph: 0xe412 },
  check: { ios: 'checkmark', android: 'check', glyph: 0xe5ca },
  close: { ios: 'xmark', android: 'close', glyph: 0xe5cd },
  describe: { ios: 'text.bubble', android: 'chat', glyph: 0xe0b7 },
  diary: { ios: 'fork.knife', android: 'restaurant', glyph: 0xe56c },
  document: { ios: 'doc.text', android: 'description', glyph: 0xe873 },
  down: { ios: 'chevron.down', android: 'keyboard_arrow_down', glyph: 0xe313 },
  export: { ios: 'square.and.arrow.up', android: 'ios_share', glyph: 0xe6b8 },
  external: { ios: 'arrow.up.right', android: 'arrow_outward', glyph: 0xf8ce },
  forward: { ios: 'chevron.right', android: 'chevron_right', glyph: 0xe5cc },
  heart: { ios: 'heart', android: 'favorite', glyph: 0xe87d },
  hide: { ios: 'eye.slash', android: 'visibility_off', glyph: 0xe8f5 },
  history: { ios: 'clock.arrow.circlepath', android: 'history', glyph: 0xe889 },
  image: { ios: 'photo', android: 'image', glyph: 0xe3f4 },
  info: { ios: 'info.circle', android: 'info', glyph: 0xe88e },
  manual: { ios: 'square.and.pencil', android: 'edit', glyph: 0xe3c9 },
  privacy: { ios: 'lock.shield', android: 'shield', glyph: 0xe9e0 },
  remove: { ios: 'minus', android: 'remove', glyph: 0xe15b },
  search: { ios: 'magnifyingglass', android: 'search', glyph: 0xe8b6 },
  send: { ios: 'arrow.up', android: 'arrow_upward', glyph: 0xe5d8 },
  settings: { ios: 'gearshape', android: 'settings', glyph: 0xe8b8 },
  target: { ios: 'target', android: 'target', glyph: 0xe719 },
  trash: { ios: 'trash', android: 'delete', glyph: 0xe872 },
  trends: { ios: 'chart.bar', android: 'bar_chart', glyph: 0xe26b },
  up: { ios: 'chevron.up', android: 'keyboard_arrow_up', glyph: 0xe316 },
  warning: { ios: 'exclamationmark.triangle', android: 'warning', glyph: 0xe002 },
} as const satisfies Record<string, { ios: SFSymbol; android: AndroidSymbol; glyph: number }>;

export type IconName = keyof typeof ICONS;

/** Decorative: the control around it carries the accessible label. A raw colour is for the camera screens only. */
export function Icon({ name, size = 22, color = 'text', tint }: { name: IconName; size?: number; color?: keyof Colors; tint?: string }) {
  const colors = useColors();
  const { ios, glyph } = ICONS[name];
  const ink = tint ?? colors[color];
  if (!SYMBOL_FONT) return <SymbolView name={ios} size={size} tintColor={ink} style={{ width: size, height: size }} />;
  return (
    // Drawn here and not by `SymbolView`. On Android that loads the font anew for every single icon and shows nothing until it is
    // done, so on each screen the icons came in after the words. This font is there from the start, with the others (`fonts.ts`).
    <View style={[styles.box, { width: size, height: size }]}>
      <Text
        importantForAccessibility="no"
        // The box does not grow with the text size of the phone, so neither may the symbol in it.
        allowFontScaling={false}
        style={{ fontFamily: SYMBOL_FONT.name, fontSize: size, lineHeight: size, color: ink }}>
        {String.fromCharCode(glyph)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
});
