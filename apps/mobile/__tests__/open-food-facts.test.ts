import { OpenFoodFactsLookup } from '@/services/open-food-facts';

const lookup = (body: unknown, status = 200) =>
  new OpenFoodFactsLookup(() => 'id', async () => new Response(JSON.stringify(body), { status })).find('3017620422003');

const nutriments = { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9 };

describe('OpenFoodFactsLookup', () => {
  it('maps a product and its serving', async () => {
    const item = await lookup({
      product: { product_name: 'Nutella', brands: 'Ferrero, Nutella', serving_size: '15 g', serving_quantity: '15', nutriments },
    });
    expect(item).toMatchObject({
      name: 'Nutella, Ferrero',
      grams: { likely: 15 },
      per100g: { kcal: 539 },
      portions: [{ label: '15 g', grams: 15 }],
      confidence: 'high',
    });
  });

  it('converts kilojoules when kilocalories are missing', async () => {
    const item = await lookup({ product: { product_name: 'X', nutriments: { 'energy-kj_100g': 418.4 } } });
    expect(item?.per100g.kcal).toBeCloseTo(100);
    expect(item?.assumption).toBeDefined();
  });

  it('treats a product without energy data as unknown rather than 0 kcal', async () => {
    expect(await lookup({ product: { product_name: 'X', nutriments: { proteins_100g: 3 } } })).toBeUndefined();
  });

  it('distinguishes a missing product from an outage', async () => {
    expect(await lookup({}, 404)).toBeUndefined();
    await expect(lookup({}, 502)).rejects.toMatchObject({ code: 'busy' });
  });
});
