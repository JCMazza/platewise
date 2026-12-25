import { OpenFoodFactsLookup } from '@/services/open-food-facts';

const lookup = (body: unknown, status = 200) =>
  new OpenFoodFactsLookup(() => 'id', async () => new Response(JSON.stringify(body), { status })).find('3017620422003');

const nutriments = { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9 };

describe('OpenFoodFactsLookup', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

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

  it.each([
    ['kilojoules in the field for kilocalories', { 'energy-kcal_100g': 2252 }],
    ['the two units mixed up', { 'energy-kcal_100g': 2252, 'energy-kj_100g': 538 }],
    ['a 0 beside the right number of kilojoules', { 'energy-kcal_100g': 0, 'energy-kj_100g': 2252 }],
  ])('counts a hazelnut spread with 538 kcal when its entry has %s', async (_, energy) => {
    const item = await lookup({ product: { product_name: 'Hazelnut spread', nutriments: { ...nutriments, ...energy } } });
    expect(item?.per100g.kcal).toBeCloseTo(538.2, 1);
    expect(item).toMatchObject({ confidence: 'high' });
    expect(item?.assumption).toBeUndefined();
  });

  it.each([
    ['all its macros', { proteins_100g: 0, carbohydrates_100g: 0, fat_100g: 100 }, 'high'],
    ['only its fat', { fat_100g: 100 }, 'medium'],
  ])('counts a spoon of oil in full when its label rounds the calories up and the entry has %s', async (_, macros, confidence) => {
    const energy = { 'energy-kcal_100g': 929 };
    const item = await lookup({ product: { product_name: 'Coconut oil', serving_quantity: 14, nutriments: { ...energy, ...macros } } });
    expect(item).toMatchObject({ grams: { likely: 14 }, per100g: { kcal: 902 }, confidence });
  });

  it('still reads the kilojoules of an oil as kilojoules', async () => {
    const item = await lookup({ product: { product_name: 'Oil', nutriments: { 'energy-kcal_100g': 3700, fat_100g: 100 } } });
    expect(item?.per100g.kcal).toBeCloseTo(884.3, 1);
  });

  // Kilojoules again in the first one, but the second has the same ratio and is right. Only the label can tell.
  it.each([
    ['milk', 268, { proteins_100g: 3.4, carbohydrates_100g: 4.8, fat_100g: 3.6 }],
    ['port', 148, { proteins_100g: 0.1, carbohydrates_100g: 9, fat_100g: 0 }],
    ['a sweetener', 0, { proteins_100g: 0, carbohydrates_100g: 100, fat_100g: 0 }],
    ['a spread with too few calories', 53.9, nutriments],
  ])('keeps the calories of %s that do not fit the macros, and asks to compare them with the label', async (name, kcal, macros) => {
    const item = await lookup({ product: { product_name: name, nutriments: { ...macros, 'energy-kcal_100g': kcal } } });
    expect(item).toMatchObject({
      per100g: { kcal },
      confidence: 'low',
      assumption: 'Compare the calories with the label: they do not fit the protein, carbs and fat.',
    });
  });

  it('asks to compare the calories when no food can have as many, in either unit', async () => {
    const item = await lookup({ product: { product_name: 'X', nutriments: { ...nutriments, 'energy-kcal_100g': 5390 } } });
    expect(item).toMatchObject({ confidence: 'low', assumption: expect.stringMatching(/^Compare the calories with the label/) });
  });

  it.each([
    ['575 g of carbs', { ...nutriments, carbohydrates_100g: 575 }],
    ['575 g of carbs and nothing else', { 'energy-kcal_100g': 539, carbohydrates_100g: 575 }],
    ['110 g of protein, carbs and fat together', { 'energy-kcal_100g': 590, proteins_100g: 40, carbohydrates_100g: 40, fat_100g: 30 }],
  ])('asks to compare the values with the label when 100 g are said to hold %s', async (_, impossible) => {
    const item = await lookup({ product: { product_name: 'X', nutriments: impossible } });
    expect(item).toMatchObject({
      confidence: 'low',
      assumption: 'Compare the nutrition values with the label: together they weigh more than the food.',
    });
  });

  it.each([
    ['rounding takes the macros a little above 100 g', { 'energy-kcal_100g': 400, proteins_100g: 1, carbohydrates_100g: 100, fat_100g: 1 }],
    ['a drink has next to nothing in it', { 'energy-kcal_100g': 0, proteins_100g: 0, carbohydrates_100g: 0.4, fat_100g: 0 }],
    ['the calories of a spirit come from its alcohol', { 'energy-kcal_100g': 231, proteins_100g: 0, carbohydrates_100g: 0, fat_100g: 0 }],
  ])('does not send anybody to the label when %s', async (_, values) => {
    const item = await lookup({ product: { product_name: 'X', nutriments: values } });
    expect(item).toMatchObject({ per100g: { kcal: values['energy-kcal_100g'] }, confidence: 'high' });
    expect(item?.assumption).toBeUndefined();
  });

  it('finds a product whose entry has null where something is missing', async () => {
    const item = await lookup({ product: { product_name: null, brands: null, serving_size: null, serving_quantity: null, nutriments } });
    expect(item).toMatchObject({ name: 'Product 3017620422003', grams: { likely: 100 }, confidence: 'high' });
    expect(await lookup({ product: { product_name: 'X', nutriments: null } })).toBeUndefined();
  });

  it('distinguishes a missing product from an outage', async () => {
    expect(await lookup({}, 404)).toBeUndefined();
    await expect(lookup({}, 502)).rejects.toMatchObject({ code: 'busy' });
  });

  it('gives up after 8 seconds when the connection goes quiet in the middle of the answer', async () => {
    jest.useFakeTimers();
    const goesQuiet: typeof fetch = async (_url, init) => {
      const response = new Response('{}');
      jest.spyOn(response, 'json').mockImplementation(
        () => new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
      );
      return response;
    };
    const waiting = jest.fn();
    new OpenFoodFactsLookup(() => 'id', goesQuiet).find('3017620422003').catch(waiting);
    await jest.advanceTimersByTimeAsync(7_900);
    expect(waiting).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(200);
    expect(waiting).toHaveBeenCalledWith(expect.objectContaining({ code: 'offline' }));
  });
});
