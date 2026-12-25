export interface SymbolFont {
  name: string;
  font: number;
}

/** An iPhone brings its own symbols. Android draws them from a font that comes with the app: `symbol-font.android.ts`. */
export const SYMBOL_FONT: SymbolFont | undefined = undefined;
