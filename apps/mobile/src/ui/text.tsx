import { Platform, StyleSheet, Text, useWindowDimensions, type StyleProp, type TextProps, type TextStyle } from 'react-native';
import { fonts, useColors, type Colors } from './theme';

const VARIANTS = {
  /** The opening line of a first-run screen. */
  display: { fontFamily: fonts.serif, fontSize: 40, lineHeight: 44, letterSpacing: -0.6 },
  /** The one number a screen is about. An iPhone cuts off what reaches below a line, which the 5 of this typeface does in a lower one. */
  hero: { fontFamily: fonts.serif, fontSize: 60, lineHeight: process.env.EXPO_OS === 'ios' ? 66 : 62, letterSpacing: -1 },
  title: { fontFamily: fonts.serif, fontSize: 32, lineHeight: 38, letterSpacing: -0.3 },
  heading: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24, letterSpacing: -0.1 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  /** The sentence a paragraph opens with. Unlike `heading` it is not announced as one. */
  lead: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  /** A number in a list. The digits share one width, so a column of them lines up. */
  value: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  /** The name of a group of rows. */
  overline: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.9, textTransform: 'uppercase' },
} satisfies Record<string, TextStyle>;

/** Large type stays readable without growing much, so the system text size enlarges it less. */
const MAX_SCALE: Partial<Record<keyof typeof VARIANTS, number>> = { display: 1.2, hero: 1.2, title: 1.4 };
/** From version 14 on, Android itself enlarges large type much less than small type, until the text is twice its ordinary size. */
const CURVE = { version: 34, largeType: 24, end: 2 } as const;
const HEADINGS: ReadonlySet<keyof typeof VARIANTS> = new Set(['display', 'title', 'heading', 'overline']);

export interface AppTextProps extends TextProps {
  variant?: keyof typeof VARIANTS;
  color?: keyof Colors;
  /** For a headline, a centred note or a short paragraph: lines of similar length, and no single word left alone on the last one. */
  balanced?: boolean;
}

export function AppText({ variant = 'body', color = 'text', balanced = false, maxFontSizeMultiplier, style, ...props }: AppTextProps) {
  const colors = useColors();
  const { fontScale } = useWindowDimensions();
  const limit = maxFontSizeMultiplier ?? MAX_SCALE[variant] ?? 2;
  const look = [VARIANTS[variant], { color: colors[color] }, style];
  const largest = sizeAtLimit(look, limit, fontScale);
  return (
    <Text
      accessibilityRole={HEADINGS.has(variant) ? 'header' : undefined}
      maxFontSizeMultiplier={limit}
      allowFontScaling={largest === undefined}
      textBreakStrategy={balanced ? 'balanced' : undefined}
      lineBreakStrategyIOS={balanced ? 'push-out' : undefined}
      {...props}
      style={[look, largest]}
    />
  );
}

/**
 * The size of a text that has reached its limit, for a phone that is not to enlarge it any further. Android would stop the
 * letters there and let the height of their lines go on, so that the words hang in lines much too high for them. An iPhone
 * stops both together and needs no help.
 */
function sizeAtLimit(look: StyleProp<TextStyle>, limit: number, fontScale: number): TextStyle | undefined {
  if (process.env.EXPO_OS !== 'android' || fontScale <= limit) return undefined;
  const { fontSize, lineHeight, letterSpacing }: TextStyle = StyleSheet.flatten(look) ?? {};
  if (fontSize === undefined || lineHeight === undefined) return undefined;
  // On the curve large type does not get as far as its limit, and its lines keep to its letters.
  if (Number(Platform.Version) >= CURVE.version && fontSize >= CURVE.largeType && fontScale <= CURVE.end) return undefined;
  return { fontSize: fontSize * limit, lineHeight: lineHeight * limit, letterSpacing: letterSpacing && letterSpacing * limit };
}
