import type { ViewStyle } from 'react-native';

type BoxShadow = ViewStyle['boxShadow'];
interface DrawnShadow {
  offsetX: number;
  offsetY: number;
  blurRadius?: number;
  spreadDistance?: number;
  color?: unknown;
}

/**
 * What a phone draws for this style. When React Native cannot read one of the shadows, for example because a length has no unit,
 * it leaves all of them out and says nothing about it. So a style that has a shadow does not mean that one can be seen.
 */
export function drawnShadows(shadow: BoxShadow): DrawnShadow[] {
  return jest.requireActual<{ default: (shadow: BoxShadow) => DrawnShadow[] }>('react-native/Libraries/StyleSheet/processBoxShadow').default(shadow);
}
