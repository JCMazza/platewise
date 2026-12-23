import { describe, expect, it } from 'vitest';
import { defaultPortion, readableName } from './catalog';
import { usdaCatalog } from './usda';

const catalog = usdaCatalog();
const names = (query: string, limit = 5) => catalog.search(query, limit).map((food) => food.name);

describe('USDA catalogue search', () => {
  // The first result is what a user sees on top and what the matcher is offered first.
  it.each([
    ['apple', 'Apple, raw'],
    ['bananas', 'Banana, raw'],
    ['olive oil', 'Olive oil'],
    ['avocado', 'Avocado, raw'],
    ['courgette', 'Summer squash, green, raw'],
    ['zucchini bread', 'Bread, zucchini'],
    ['yoghurt', /^Yogurt/],
    ['fries', /french fries/i],
    ['cookies', /^Cookie/],
    ['brownies', /brownie/i],
    ['smoothies', /smoothie/i],
    ['egg', /^Egg, whole/],
    ['fried egg', /^Egg, whole, fried/],
    ['salmon', /^Fish, salmon/i],
    ['steak', 'Beef, steak, NFS'],
    ['milk', 'Milk, NFS'],
    ['rice', 'Rice, cooked, NFS'],
    ['white rice', /^Rice, white, cooked/],
    ['butter', 'Butter, NFS'],
    ['coffee', 'Coffee, brewed'],
    ['chicken', /^Chicken, NS as to part, baked/],
    ['chicken breast', /^Chicken breast, NS as to cooking method/],
    ['ground beef', 'Beef, ground'],
    ['raw chicken', /^Chicken.* raw$/],
    ['shrimp', 'Shrimp, NFS'],
  ])('ranks the plain food first for "%s"', (query, expected) => {
    expect(names(query, 1)[0]).toMatch(expected);
  });

  it('finds foods while the word is still being typed', () => {
    expect(names('brocc').join()).toMatch(/broccoli/i);
  });

  it('hides database jargon from names and measures', () => {
    expect(readableName('Milk, NFS')).toBe('Milk');
    expect(readableName('Chicken breast, NS as to cooking method, skin eaten')).toBe('Chicken breast, skin eaten');
    expect(readableName('Rice, white, cooked, as ingredient')).toBe('Rice, white, cooked');
    expect(readableName('Cheese,  with wine')).toBe('Cheese, with wine');
    const labels = catalog.search('yogurt', 50).flatMap((food) => food.portions.map(({ label }) => label));
    expect(labels.filter((label) => /NFS|NS as to/.test(label))).toEqual([]);
  });

  it('still returns partial matches when one word is unknown', () => {
    expect(names('zzzz salmon').length).toBeGreaterThan(0);
  });

  it('returns nothing for blank or meaningless queries', () => {
    expect(names('  ')).toEqual([]);
    expect(names('qqqqq')).toEqual([]);
  });

  it.each(['olive oil', 'watermelon', 'mayonnaise', 'almonds', 'banana'])('starts %s from a sensible portion', (query) => {
    const [food] = catalog.search(query, 1);
    expect(food).toBeDefined();
    if (!food) return;
    const { grams } = defaultPortion(food);
    expect((food.per100g.kcal * grams) / 100).toBeLessThan(400);
    expect(grams).toBeLessThanOrEqual(500);
  });

  it('has physically possible values throughout', () => {
    for (const food of catalog.search('raw', 5000)) {
      const { kcal, protein, carbs, fat } = food.per100g;
      expect(kcal, food.name).toBeLessThanOrEqual(902);
      expect(protein + carbs + fat, food.name).toBeLessThanOrEqual(105);
    }
  });
});
