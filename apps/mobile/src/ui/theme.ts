import { useColorScheme } from 'react-native';

const light = {
  background: '#F7F5F0',
  surface: '#FFFFFF',
  sunken: '#ECE8DF',
  text: '#1C2624',
  textMuted: '#5A6663',
  border: '#DDD8CC',
  primary: '#1C6B58',
  onPrimary: '#FFFFFF',
  primarySoft: '#DCEBE5',
  danger: '#A5382B',
  protein: '#2a78d6',
  carbs: '#eb6834',
  fat: '#1baf7a',
};
export type Colors = typeof light;

const dark: Colors = {
  background: '#111716',
  surface: '#1C2422',
  sunken: '#2A3431',
  text: '#EDF2F0',
  textMuted: '#A3B0AC',
  border: '#33403C',
  primary: '#74CDB2',
  onPrimary: '#0C1F19',
  primarySoft: '#1F3D35',
  danger: '#F0978A',
  protein: '#3987e5',
  carbs: '#d95926',
  fat: '#199e70',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 16, lg: 24, full: 999 } as const;
/** The smallest comfortable touch target on both platforms. */
export const TOUCH = 48;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}
