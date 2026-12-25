import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAX_CONTENT_WIDTH, space } from './theme';

/** A 360 dp wide phone with text at 130 %: the tightest case in which two tiles, or three short fields, still hold their words. */
const TIGHTEST = 360 / 1.3;

/** False on a narrow phone or with large system text. Things that stand next to each other then go one below the other. */
export function useSideBySide(): boolean {
  const { width, fontScale } = useWindowDimensions();
  return width / fontScale >= TIGHTEST;
}

/**
 * How wide the content of a `Screen` is between its margins. Worked out from the window and not measured, so whatever
 * depends on it is right from the first frame on.
 */
export function useContentWidth(): number {
  const { width } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  return Math.min(width - left - right, MAX_CONTENT_WIDTH) - 2 * space.screen;
}
