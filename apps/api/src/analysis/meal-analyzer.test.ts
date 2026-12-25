import { createCatalog, itemNutrients, type FoodItem } from '@platewise/core';
import { describe, expect, it, vi } from 'vitest';
import { MealAnalyzer, type MealAnalyzerDependencies } from './meal-analyzer';
import type { ObservedItem, ObservedMeal, RevisedMeal } from './observation';

const catalog = createCatalog([
  { fdcId: 1, name: 'Rice, white, cooked', per100g: { kcal: 129, protein: 2.7, carbs: 28, fat: 0.3, fiber: 0.4 }, portions: [{ label: '1 cup', grams: 158 }] },
  { fdcId: 2, name: 'Rice, fried', per100g: { kcal: 400, protein: 5, carbs: 30, fat: 25, fiber: 1 }, portions: [] },
]);

const rice: ObservedItem = {
  name: 'White rice',
  searchQuery: 'rice white cooked',
  grams: { low: 150, likely: 200, high: 260 },
  confidence: 'high',
  assumption: null,
  typicalPer100g: { kcal: 130, protein: 3, carbs: 28, fat: 0, fiber: 0 },
  statedNutrition: null,
};

function setup(observed: Partial<ObservedMeal>, overrides: Partial<MealAnalyzerDependencies> = {}, revised?: RevisedMeal) {
  const meal: ObservedMeal = { title: 'Lunch', items: [rice], clarification: null, ...observed };
  const match = vi.fn(async () => [1] as (number | undefined)[]);
  let id = 0;
  const analyzer = new MealAnalyzer({
    vision: { observe: async () => meal },
    language: { observe: async () => meal, revise: async () => revised ?? { title: '', items: [] } },
    matcher: { match },
    catalog,
    newId: () => `new-${++id}`,
    onMatcherFailure: vi.fn(),
    demo: false,
    ...overrides,
  });
  return { analyzer, match };
}

const scan = { kind: 'photo' as const, images: [{ mediaType: 'image/jpeg' as const, data: 'AAAA' }] };

describe('scanning a meal', () => {
  it('takes calories from the database, not from the model', async () => {
    const { analyzer } = setup({ items: [{ ...rice, typicalPer100g: { ...rice.typicalPer100g, kcal: 170 } }] });
    const [item] = (await analyzer.scan(scan)).items;
    expect(item?.source).toEqual({ kind: 'usda', fdcId: 1, name: 'Rice, white, cooked' });
    expect(item && itemNutrients(item).kcal).toBeCloseTo(258);
    expect(item?.portions).toEqual([{ label: '1 cup', grams: 158 }]);
  });

  it('ignores a pick that was never offered', async () => {
    const { analyzer } = setup({}, { matcher: { match: async () => [999] } });
    expect((await analyzer.scan(scan)).items[0]?.source.kind).toBe('model-estimate');
  });

  it('falls back to a labelled estimate when matching fails', async () => {
    const onMatcherFailure = vi.fn();
    const { analyzer } = setup({}, { matcher: { match: () => Promise.reject(new Error('down')) }, onMatcherFailure });
    const [item] = (await analyzer.scan(scan)).items;
    expect(item).toMatchObject({ source: { kind: 'model-estimate' }, confidence: 'medium' });
    expect(onMatcherFailure).toHaveBeenCalledOnce();
  });

  it('lowers confidence when the match disagrees strongly with what was seen', async () => {
    const { analyzer } = setup({}, { matcher: { match: async () => [2] } });
    expect((await analyzer.scan(scan)).items[0]?.confidence).toBe('low');
  });

  it('uses printed nutrition values and skips the database', async () => {
    const statedNutrition = { grams: 40, kcal: 200, protein: 4, carbs: null, fat: null, fiber: null };
    const { analyzer, match } = setup({ items: [{ ...rice, statedNutrition }] });
    const [item] = (await analyzer.scan(scan)).items;
    expect(item?.source.kind).toBe('label');
    expect(item?.per100g).toMatchObject({ kcal: 500, protein: 10, carbs: 28 });
    expect(match).not.toHaveBeenCalled();
  });

  it('spreads stated calories over typical macros so that they add up', async () => {
    const statedNutrition = { grams: null, kcal: 520, protein: null, carbs: null, fat: null, fiber: null };
    const { analyzer } = setup({ items: [{ ...rice, statedNutrition }] });
    const [item] = (await analyzer.scan(scan)).items;
    // 200 g likely, so 260 kcal per 100 g: twice the typical 130 kcal.
    expect(item?.per100g).toMatchObject({ kcal: 260, protein: 6, carbs: 56 });
    expect(item?.assumption).toMatch(/estimated/);
  });

  it('accepts a rounded oil label', async () => {
    const statedNutrition = { grams: 14, kcal: 130, protein: 0, carbs: 0, fat: 14, fiber: null };
    const { analyzer } = setup({ items: [{ ...rice, statedNutrition }] });
    expect((await analyzer.scan(scan)).items[0]).toMatchObject({ source: { kind: 'label' }, per100g: { kcal: 902 } });
  });

  it('rejects a printed value that is physically impossible', async () => {
    const statedNutrition = { grams: 10, kcal: 500, protein: null, carbs: null, fat: null, fiber: null };
    const { analyzer } = setup({ items: [{ ...rice, statedNutrition }] });
    expect((await analyzer.scan(scan)).items[0]?.source.kind).toBe('model-estimate');
  });

  it('repairs inconsistent weights', async () => {
    const { analyzer } = setup({ items: [{ ...rice, grams: { low: 900, likely: -4, high: 1e9 } }] });
    expect((await analyzer.scan(scan)).items[0]?.grams).toEqual({ low: 0, likely: 900, high: 5000 });
  });

  it('reports images without food instead of logging nothing', async () => {
    await expect(setup({ items: [] }).analyzer.scan(scan)).rejects.toMatchObject({ code: 'no-food-found' });
  });

  it('drops a malformed question but keeps the meal', async () => {
    const { analyzer } = setup({ clarification: { question: 'Any oil?', options: ['Yes'] } });
    const draft = await analyzer.scan(scan);
    expect(draft.clarification).toBeUndefined();
    expect(draft.items).toHaveLength(1);
  });
});

describe('revising a meal', () => {
  const current: FoodItem = {
    id: 'keep',
    name: 'My rice',
    grams: { low: 200, likely: 200, high: 200 },
    per100g: { kcal: 111, protein: 1, carbs: 1, fat: 1, fiber: 1 },
    source: { kind: 'custom' },
    confidence: 'high',
    portions: [],
  };
  const revisedItem = { ...rice, existingId: 'keep', sameFood: true, grams: { low: 100, likely: 100, high: 100 } };

  it('keeps nutrition data when only the amount changed', async () => {
    const { analyzer, match } = setup({}, {}, { title: '', items: [revisedItem] });
    const draft = await analyzer.revise({ items: [current], instruction: 'half' });
    expect(draft.items[0]).toMatchObject({ id: 'keep', name: 'My rice', per100g: current.per100g, grams: { likely: 100 } });
    expect(match).not.toHaveBeenCalled();
  });

  it('looks changed and added foods up again, in order', async () => {
    const added = { ...rice, name: 'Extra rice', existingId: null, sameFood: false };
    const { analyzer } = setup({}, {}, { title: 'Rice twice', items: [added, revisedItem] });
    const draft = await analyzer.revise({ items: [current], instruction: 'more' });
    expect(draft.items.map((item) => item.id)).toEqual(['new-1', 'keep']);
    expect(draft.items[0]?.source.kind).toBe('usda');
  });

  it('makes two foods of one that was split, each with an id and a name of its own and both with the same values', async () => {
    const plain = { ...revisedItem, grams: { low: 120, likely: 120, high: 120 } };
    const withSauce = { ...revisedItem, name: 'Rice with sauce', grams: { low: 80, likely: 80, high: 80 } };
    const { analyzer, match } = setup({}, {}, { title: '', items: [plain, withSauce] });
    const { items } = await analyzer.revise({ items: [current], instruction: '120 g was plain and 80 g had sauce' });
    expect(items).toMatchObject([
      { id: 'keep', name: 'My rice', grams: { likely: 120 }, per100g: current.per100g, source: current.source },
      { id: 'new-1', name: 'Rice with sauce', grams: { likely: 80 }, per100g: current.per100g, source: current.source },
    ]);
    expect(match).not.toHaveBeenCalled();
  });

  it('gives a corrected weight the same upper limit as a new one', async () => {
    const huge = { low: 50, likely: 50_000, high: 60_000 };
    const items = [
      { ...revisedItem, grams: huge },
      { ...revisedItem, grams: huge, existingId: null, sameFood: false },
    ];
    const draft = await setup({}, {}, { title: '', items }).analyzer.revise({ items: [current], instruction: 'more' });
    expect(draft.items.map(({ grams }) => grams)).toEqual([
      { low: 50, likely: 5000, high: 5000 },
      { low: 50, likely: 5000, high: 5000 },
    ]);
  });

  it('does not trust an id that is not in the meal', async () => {
    const { analyzer } = setup({}, {}, { title: '', items: [{ ...revisedItem, existingId: 'invented' }] });
    expect((await analyzer.revise({ items: [current], instruction: 'x' })).items[0]?.id).toBe('new-1');
  });
});
