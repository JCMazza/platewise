import { Text, type TextProps, type TextStyle } from 'react-native';
import { useColors, type Colors } from './theme';

const VARIANTS = {
  hero: { fontSize: 44, lineHeight: 50, fontWeight: '700', letterSpacing: -1 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -0.4 },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 23 },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  small: { fontSize: 13, lineHeight: 18 },
} satisfies Record<string, TextStyle>;

export interface AppTextProps extends TextProps {
  variant?: keyof typeof VARIANTS;
  color?: keyof Colors;
}

export function AppText({ variant = 'body', color = 'text', style, ...props }: AppTextProps) {
  const colors = useColors();
  const isHeading = variant === 'title' || variant === 'heading';
  return (
    <Text
      accessibilityRole={isHeading ? 'header' : undefined}
      {...props}
      style={[VARIANTS[variant], { color: colors[color] }, style]}
    />
  );
}
