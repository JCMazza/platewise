import { z } from 'zod';
import { exactly, kcalFromMacros, type FoodItem, type Nutrients } from '@platewise/core';
import { MealApiError } from './meal-api';

export interface BarcodeLookup {
  /** Resolves to `undefined` when the product is unknown or has no usable nutrition data. */
  find(barcode: string): Promise<FoodItem | undefined>;
}

const FIELDS = 'code,product_name,brands,serving_size,serving_quantity,nutriments';
const TIMEOUT_MS = 8_000;
const DEFAULT_PORTION_GRAMS = 100;

/** Contributors type these values, so numbers may arrive as strings and any field may be missing or null. */
const looseNumber = z.preprocess((value) => {
  const parsed = typeof value === 'string' ? Number.parseFloat(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}, z.number().optional());

const productSchema = z.object({
  product: z
    .object({
      product_name: z.string().nullish(),
      brands: z.string().nullish(),
      serving_size: z.string().nullish(),
      serving_quantity: looseNumber,
      nutriments: z.preprocess(
        (value) => value ?? {},
        z.object({
          'energy-kcal_100g': looseNumber,
          'energy-kj_100g': looseNumber,
          proteins_100g: looseNumber,
          carbohydrates_100g: looseNumber,
          fat_100g: looseNumber,
          fiber_100g: looseNumber,
        }),
      ),
    })
    .nullish(),
});

const KJ_PER_KCAL = 4.184;
/** Pure fat has about 900 kcal per 100 g, and nothing edible has more. */
const MAX_KCAL = 902;
/** Every value is rounded for itself, so the sum of right ones can come out a little above 100 g. */
const MAX_MACRO_GRAMS = 105;
/** Below this, rounding alone can put the calories and the macros far apart: 1 kcal beside 0.6 g of carbs is no contradiction. */
const MIN_COMPARABLE_KCAL = 20;

/** The calories of 100 g, if the entry states them in one of its two fields. `fromMacros` is what the known macros account for. */
function statedKcal(kcal: number | undefined, kj: number | undefined, fromMacros: number): number | undefined {
  // Labels round a spoon of oil: 130 kcal in 14 g come to 929 in 100 g. Kilojoules would be about four times what the macros
  // account for, so a number less than twice as high is in kilocalories.
  if (kcal !== undefined && kcal > MAX_KCAL && kcal < fromMacros * 2) return MAX_KCAL;
  // Only a number that cannot be kilocalories is taken for kilojoules. A lower one looks wrong beside the macros of a port or a
  // sherry too, and is right there: the calories come from the alcohol.
  if (kcal !== undefined && kcal > MAX_KCAL) return kcal / KJ_PER_KCAL;
  // A 0 beside kilojoules was never filled in. A 0 on its own is meant: a sweetener is all carbs and has no calories.
  return kcal || (kj === undefined ? kcal : kj / KJ_PER_KCAL);
}

/** Asks for a look at the label when the values cannot be right. They are kept: which of them is wrong cannot be told from here. */
function doubtAbout({ kcal, protein, carbs, fat, fiber }: Nutrients, isComplete: boolean): string | undefined {
  if (Math.max(protein, carbs, fat, fiber) > 100 || protein + carbs + fat > MAX_MACRO_GRAMS) {
    return 'Compare the nutrition values with the label: together they weigh more than the food.';
  }
  const fromMacros = kcalFromMacros({ protein, carbs, fat });
  // Kilojoules in the field for kilocalories come out at about four times what the macros account for.
  const isOff = isComplete && fromMacros >= MIN_COMPARABLE_KCAL && (kcal < fromMacros / 2 || kcal > fromMacros * 3.5);
  return isOff || kcal > MAX_KCAL ? 'Compare the calories with the label: they do not fit the protein, carbs and fat.' : undefined;
}

/**
 * Barcode data from Open Food Facts (ODbL; the app shows the attribution). Called from the phone
 * because the service limits requests per address, which one shared server would soon exceed.
 */
export class OpenFoodFactsLookup implements BarcodeLookup {
  constructor(
    private readonly newId: () => string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async find(barcode: string): Promise<FoodItem | undefined> {
    const { product } = productSchema.parse(await this.request(barcode));
    if (!product) return undefined;
    const { nutriments } = product;
    const protein = nutriments.proteins_100g;
    const carbs = nutriments.carbohydrates_100g;
    const fat = nutriments.fat_100g;
    const kcal =
      statedKcal(
        nutriments['energy-kcal_100g'],
        nutriments['energy-kj_100g'],
        kcalFromMacros({ protein: protein ?? 0, carbs: carbs ?? 0, fat: fat ?? 0 }),
      ) ??
      (protein !== undefined && carbs !== undefined && fat !== undefined
        ? kcalFromMacros({ protein, carbs, fat })
        : undefined);
    // Without an energy value the entry would silently log 0 kcal.
    if (kcal === undefined) return undefined;

    const brand = product.brands?.split(',')[0]?.trim();
    const name = [product.product_name?.trim(), brand].filter(Boolean).join(', ').slice(0, 200) || `Product ${barcode}`;
    const serving = product.serving_quantity && product.serving_quantity > 0 ? product.serving_quantity : undefined;
    const isComplete = protein !== undefined && carbs !== undefined && fat !== undefined;
    const per100g = { kcal, protein: protein ?? 0, carbs: carbs ?? 0, fat: fat ?? 0, fiber: nutriments.fiber_100g ?? 0 };
    const doubt = doubtAbout(per100g, isComplete);
    const assumption = doubt ?? (isComplete ? undefined : 'Some nutrition values are missing for this product');
    return {
      id: this.newId(),
      name,
      grams: exactly(serving ?? DEFAULT_PORTION_GRAMS),
      per100g,
      source: { kind: 'open-food-facts', barcode, name },
      confidence: doubt ? 'low' : isComplete ? 'high' : 'medium',
      ...(assumption ? { assumption } : {}),
      portions: serving ? [{ label: product.serving_size?.trim() || '1 serving', grams: serving }] : [],
    };
  }

  /** The answer as JSON. It holds no product when the database has none under this number. */
  private async request(barcode: string): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await this.fetchFn(`https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=${FIELDS}`, {
        headers: { 'user-agent': 'Platewise/0.1' },
        signal: controller.signal,
      });
      if (response.status === 404) return {};
      if (!response.ok) throw new MealApiError('busy', 'The product database is not responding. Please try again.');
      // Read here, where the time limit still runs: a connection can go quiet in the middle of an answer.
      return await response.json();
    } catch (error) {
      if (error instanceof MealApiError) throw error;
      throw new MealApiError('offline', 'The product database could not be reached. Check your connection.');
    } finally {
      clearTimeout(timer);
    }
  }
}
