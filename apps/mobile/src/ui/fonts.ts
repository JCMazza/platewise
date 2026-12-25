import { InstrumentSans_400Regular } from '@expo-google-fonts/instrument-sans/400Regular';
import { InstrumentSans_600SemiBold } from '@expo-google-fonts/instrument-sans/600SemiBold';
import { InstrumentSerif_400Regular } from '@expo-google-fonts/instrument-serif/400Regular';
import { SYMBOL_FONT } from './symbol-font';
import { fonts } from './theme';

/** The font files behind the names in `fonts`. Both families use the SIL Open Font License. */
const TYPEFACES: Record<(typeof fonts)[keyof typeof fonts], number> = {
  InstrumentSerif_400Regular,
  InstrumentSans_400Regular,
  InstrumentSans_600SemiBold,
};

/** Everything `useFonts` has to load before the first screen shows. */
export const FONT_FILES: Record<string, number> = { ...TYPEFACES, ...(SYMBOL_FONT && { [SYMBOL_FONT.name]: SYMBOL_FONT.font }) };
