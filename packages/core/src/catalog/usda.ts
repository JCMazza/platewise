import { createCatalog, readableMeasure, type CatalogFood, type FoodCatalog } from './catalog';
import rows from './usda.data.json';

type Row = [
  fdcId: number,
  name: string,
  kcal: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number,
  portions: [label: string, grams: number][],
];

/**
 * Measures for a laboratory, not for a plate: what an ounce of dry rice "yields", "1 oz dry, yield after cooking", or
 * cheese by the "cubic inch". A "breast quarter (yield after cooking, bone removed)" is something on a plate.
 */
const NO_HELP_AT_THE_TABLE = /\byields\b|\boz\b.*\byield\b|\b(?:cubic|surface|linear) inch\b/;

function toFood([fdcId, name, kcal, protein, carbs, fat, fiber, portions]: Row): CatalogFood {
  return {
    fdcId,
    name,
    per100g: { kcal, protein, carbs, fat, fiber },
    portions: portions.filter(([label]) => !NO_HELP_AT_THE_TABLE.test(label)).map(([label, grams]) => ({ label: readableMeasure(label), grams })),
  };
}

let catalog: FoodCatalog | undefined;

/** USDA FoodData Central (public domain), compiled by `tools/catalog`. Built on first use. */
export function usdaCatalog(): FoodCatalog {
  catalog ??= createCatalog((rows as unknown as Row[]).map(toFood));
  return catalog;
}
