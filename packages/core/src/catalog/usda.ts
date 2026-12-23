import { createCatalog, readableName, type CatalogFood, type FoodCatalog } from './catalog';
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

function toFood([fdcId, name, kcal, protein, carbs, fat, fiber, portions]: Row): CatalogFood {
  return {
    fdcId,
    name,
    per100g: { kcal, protein, carbs, fat, fiber },
    portions: portions.map(([label, grams]) => ({ label: readableName(label), grams })),
  };
}

let catalog: FoodCatalog | undefined;

/** USDA FoodData Central (public domain), compiled by `tools/catalog`. Built on first use. */
export function usdaCatalog(): FoodCatalog {
  catalog ??= createCatalog((rows as unknown as Row[]).map(toFood));
  return catalog;
}
