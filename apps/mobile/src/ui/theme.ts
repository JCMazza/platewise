import { useColorScheme, type ViewStyle } from 'react-native';

/**
 * Colour roles. Screens name a role, never a hex value, so light and dark stay in step.
 * `__tests__/theme.test.ts` checks the contrast of every pair of text and background used together.
 */
const light = {
  background: '#F5F3EE',
  surface: '#FFFFFF',
  /** Tracks, placeholders and buttons that are switched off: one step below the background. */
  sunken: '#ECE9E1',
  text: '#17201D',
  textMuted: '#5B6562',
  border: '#E3DFD5',
  primary: '#1C6B58',
  onPrimary: '#FFFFFF',
  primarySoft: '#DDEBE5',
  danger: '#A5382B',
  dangerSoft: '#F7E4E0',
  /** The dark green panel behind the headline number of a day. */
  hero: '#123F34',
  heroEnd: '#1A6352',
  onHero: '#FFFFFF',
  onHeroMuted: '#CFE3DD',
  heroAccent: '#A6E6D0',
  heroTrack: '#FFFFFF29',
  /** The edge of a control that has to be seen, unlike `border`: a text field, the track of a switch that is off. */
  outline: '#788581',
  /** The track of a switch that is on. In the dark it is deeper than `primary`, or the light thumb would not stand out from it. */
  switchOn: '#1C6B58',
  /** The thumb of a switch, on or off. */
  switchThumb: '#FFFFFF',
  /** Dims the screen behind a dialog. */
  scrim: '#17201D66',
  /** The bars of protein, carbs and fat. A bar ends on its track, so each has to stand out from `sunken` as well as from the card. */
  protein: '#2a78d6',
  carbs: '#d95926',
  fat: '#168f65',
};
export type Colors = typeof light;

const dark: Colors = {
  background: '#0E1312',
  surface: '#171D1B',
  sunken: '#232B29',
  text: '#ECF1EF',
  textMuted: '#A1AEAA',
  border: '#2A3431',
  primary: '#7AD3B8',
  onPrimary: '#0B1F19',
  primarySoft: '#1B332D',
  danger: '#F0978A',
  dangerSoft: '#3A211D',
  hero: '#16302A',
  heroEnd: '#1E4A3F',
  onHero: '#F2F7F5',
  onHeroMuted: '#B9CFC8',
  heroAccent: '#8FDCC3',
  heroTrack: '#FFFFFF24',
  outline: '#6F7C78',
  switchOn: '#2D866F',
  switchThumb: '#ECF1EF',
  scrim: '#000000A6',
  protein: '#3987e5',
  carbs: '#d95926',
  fat: '#199e70',
};

export const palettes = { light, dark } as const;

/** The camera screens are dark in both modes, like every camera. */
export const cameraColors = {
  background: '#000000',
  text: '#FFFFFF',
  textMuted: '#C9CFCD',
  control: '#FFFFFF24',
  field: '#1C1F1E',
  /** The edge of the note field. */
  outline: '#788581',
  record: '#F0483A',
  /** Dims the picture around the scan frame. */
  scrim: '#00000080',
} as const;

/** Loaded in `fonts.ts`. Each weight is its own family, so `fontWeight` is never set next to these. */
export const fonts = {
  serif: 'InstrumentSerif_400Regular',
  regular: 'InstrumentSans_400Regular',
  semibold: 'InstrumentSans_600SemiBold',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, /** Left and right of every screen. */ screen: 20 } as const;
export const radius = { sm: 12, md: 16, lg: 24, full: 999 } as const;
/** The smallest comfortable touch target on both platforms. */
export const TOUCH = 48;
/** The height of buttons and text fields. */
export const CONTROL = 54;
/** How thick a bar is that shows a share. */
export const BAR = 6;
/** Lines of text and columns of cards stop growing here, so a tablet does not stretch them edge to edge. */
export const MAX_CONTENT_WIDTH = 640;

export function useIsDark(): boolean {
  return useColorScheme() === 'dark';
}

export function useColors(): Colors {
  return useIsDark() ? dark : light;
}

/** The lengths need their unit: React Native leaves out a shadow without one, and says nothing about it. */
const SHADOWS: { card: ViewStyle; floating: ViewStyle } = {
  card: { boxShadow: '0 1px 2px rgba(23, 32, 29, 0.04), 0 8px 24px rgba(23, 32, 29, 0.05)' },
  floating: { boxShadow: '0 2px 6px rgba(23, 32, 29, 0.08), 0 12px 32px rgba(23, 32, 29, 0.14)' },
};
const NO_SHADOWS: typeof SHADOWS = { card: {}, floating: {} };

/** Depth comes from shadows on light backgrounds and from borders on dark ones, where shadows do not show. */
export function useShadows(): typeof SHADOWS {
  return useIsDark() ? NO_SHADOWS : SHADOWS;
}
