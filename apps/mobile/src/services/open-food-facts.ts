import { z } from 'zod';
import { exactly, kcalFromMacros, type FoodItem } from '@platewise/core';
import { MealApiError } from './meal-api';

export interface BarcodeLookup {
  /** Resolves to `undefined` when the product is unknown or has no usable nutrition data. */
  find(barcode: string): Promise<FoodItem | undefined>;
}

const FIELDS = 'code,product_name,brands,serving_size,serving_quantity,nutriments';
const TIMEOUT_MS = 8_000;
const DEFAULT_PORTION_GRAMS = 100;

/** Contributors type these values, so numbers may arrive as strings and any field may be missing. */
const looseNumber = z.preprocess((value) => {
  const parsed = typeof value === 'string' ? Number.parseFloat(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}, z.number().optional());

const productSchema = z.object({
  product: z
    .object({
      product_name: z.string().optional(),
      brands: z.string().optional(),
      serving_size: z.string().optional(),
      serving_quantity: looseNumber,
      nutriments: z
        .object({
          'energy-kcal_100g': looseNumber,
          'energy-kj_100g': looseNumber,
          proteins_100g: looseNumber,
          carbohydrates_100g: looseNumber,
          fat_100g: looseNumber,
          fiber_100g: looseNumber,
        })
        .default({}),
    })
    .optional(),
});

const KJ_PER_KCAL = 4.184;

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
    const response = await this.request(barcode);
    if (response.status === 404) return undefined;
    if (!response.ok) throw new MealApiError('busy', 'The product database is not responding. Please try again.');

    const { product } = productSchema.parse(await response.json());
    if (!product) return undefined;
    const { nutriments } = product;
    const protein = nutriments.proteins_100g;
    const carbs = nutriments.carbohydrates_100g;
    const fat = nutriments.fat_100g;
    const kj = nutriments['energy-kj_100g'];
    const kcal =
      nutriments['energy-kcal_100g'] ??
      (kj === undefined ? undefined : kj / KJ_PER_KCAL) ??
      (protein !== undefined && carbs !== undefined && fat !== undefined
        ? kcalFromMacros({ protein, carbs, fat })
        : undefined);
    // Without an energy value the entry would silently log 0 kcal.
    if (kcal === undefined) return undefined;

    const brand = product.brands?.split(',')[0]?.trim();
    const name = [product.product_name?.trim(), brand].filter(Boolean).join(', ').slice(0, 200) || `Product ${barcode}`;
    const serving = product.serving_quantity && product.serving_quantity > 0 ? product.serving_quantity : undefined;
    const isComplete = protein !== undefined && carbs !== undefined && fat !== undefined;
    return {
      id: this.newId(),
      name,
      grams: exactly(serving ?? DEFAULT_PORTION_GRAMS),
      per100g: { kcal, protein: protein ?? 0, carbs: carbs ?? 0, fat: fat ?? 0, fiber: nutriments.fiber_100g ?? 0 },
      source: { kind: 'open-food-facts', barcode, name },
      confidence: isComplete ? 'high' : 'medium',
      ...(isComplete ? {} : { assumption: 'Some nutrition values are missing for this product' }),
      portions: serving ? [{ label: product.serving_size?.trim() || '1 serving', grams: serving }] : [],
    };
  }

  private async request(barcode: string): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      return await this.fetchFn(`https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=${FIELDS}`, {
        headers: { 'user-agent': 'Platewise/0.1' },
        signal: controller.signal,
      });
    } catch {
      throw new MealApiError('offline', 'The product database could not be reached. Check your connection.');
    } finally {
      clearTimeout(timer);
    }
  }
}
