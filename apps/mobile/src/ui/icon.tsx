import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useColors, type Colors } from './theme';

const ICONS = {
  add: { ios: 'plus', android: 'add' },
  back: { ios: 'chevron.left', android: 'chevron_left' },
  barcode: { ios: 'barcode.viewfinder', android: 'barcode_scanner' },
  camera: { ios: 'camera', android: 'photo_camera' },
  check: { ios: 'checkmark', android: 'check' },
  close: { ios: 'xmark', android: 'close' },
  describe: { ios: 'text.bubble', android: 'chat' },
  down: { ios: 'chevron.down', android: 'keyboard_arrow_down' },
  forward: { ios: 'chevron.right', android: 'chevron_right' },
  image: { ios: 'photo', android: 'image' },
  manual: { ios: 'square.and.pencil', android: 'edit' },
  remove: { ios: 'minus', android: 'remove' },
  search: { ios: 'magnifyingglass', android: 'search' },
  up: { ios: 'chevron.up', android: 'keyboard_arrow_up' },
  video: { ios: 'video', android: 'videocam' },
} satisfies Record<string, SymbolViewProps['name']>;

export type IconName = keyof typeof ICONS;

/** Decorative: the control around it carries the accessible label. */
export function Icon({ name, size = 22, color = 'text' }: { name: IconName; size?: number; color?: keyof Colors }) {
  const colors = useColors();
  return <SymbolView name={ICONS[name]} size={size} tintColor={colors[color]} style={{ width: size, height: size }} />;
}
