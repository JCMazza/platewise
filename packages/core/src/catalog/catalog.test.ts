import { describe, expect, it } from 'vitest';
import { defaultPortion, readableMeasure, readableName } from './catalog';
import { usdaCatalog } from './usda';
import rows from './usda.data.json';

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
    ['wild rice', 'Wild rice, cooked'],
    ['lentils', 'Lentils, NFS'],
    ['raw lentils', 'Lentils, raw'],
    ['spaghetti', 'Pasta, cooked'],
    ['spaghetti squash', /^Spaghetti squash/],
    ['butter', 'Butter, NFS'],
    ['coffee', 'Coffee, brewed'],
    ['chicken', /^Chicken, NS as to part, baked/],
    ['chicken breast', /^Chicken breast, NS as to cooking method/],
    ['ground beef', 'Beef, ground'],
    ['raw chicken', /^Chicken.* raw$/],
    ['shrimp', 'Shrimp, NFS'],
    ['donut', 'Doughnut, NFS'],
    ['crisps', 'Potato chips, NFS'],
    ['cola', 'Soft drink, NFS'],
    ['mince', 'Beef, ground'],
  ])('ranks the plain food first for "%s"', (query, expected) => {
    expect(names(query, 1)[0]).toMatch(expected);
  });

  it('finds foods while the word is still being typed', () => {
    expect(names('brocc').join()).toMatch(/broccoli/i);
  });

  it('lists no two foods that read the same', () => {
    for (const query of ['rice', 'white rice', 'egg', 'chicken', 'bread', 'milk']) {
      const listed = names(query, 200).map(readableName);
      expect(new Set(listed).size, query).toBe(listed.length);
    }
    expect(names('white rice', 200).filter((name) => readableName(name) === 'Rice, white, cooked')).toHaveLength(1);
  });

  it('hides database jargon from names and measures', () => {
    expect(readableName('Milk, NFS')).toBe('Milk');
    expect(readableName('Chicken breast, NS as to cooking method, skin eaten')).toBe('Chicken breast, skin eaten');
    expect(readableName('Rice, white, cooked, as ingredient')).toBe('Rice, white, cooked');
    expect(readableName('Cheese,  with wine')).toBe('Cheese, with wine');
    expect(readableName('1 fl oz (NFS)')).toBe('1 fl oz');
    expect(readableName('1 cup (8 fl oz)')).toBe('1 cup (8 fl oz)');
    const labels = catalog.search('yogurt', 50).flatMap((food) => food.portions.map(({ label }) => label));
    expect(labels.filter((label) => /NFS|NS as to/.test(label))).toEqual([]);
    const drinks = ['milk', 'juice', 'coffee', 'beer'].flatMap((word) => catalog.search(word, 50)).flatMap((food) => food.portions.map(({ label }) => label));
    expect(drinks.filter((label) => /\(\s*\)/.test(label))).toEqual([]);
  });

  it('offers no measure that nobody can use at the table', () => {
    const words = ['rice', 'cheese', 'beef', 'beans', 'banana', 'fish', 'cake', 'popcorn', 'chicken'];
    const labels = words.flatMap((word) => catalog.search(word, 200)).flatMap((food) => food.portions.map(({ label }) => label));
    expect(labels.length).toBeGreaterThan(200);
    expect(labels.filter((label) => /yields|^1 oz.*yield|inch\b/.test(label))).toEqual([]);
    expect(labels).toContain('1 breast quarter');
  });

  it.each([
    ['1/2 chicken (yield after cooking, bone removed)', '1/2 chicken'],
    ['1 cup (8 fl oz)', '1 cup, 8 fl oz'],
    ['1 juice box/pouch (6.75 fl oz)', '1 juice box/pouch, 6.75 fl oz'],
    ['1 100 calorie package', '1 package, 100 calories'],
    ['1 4 oz container', '1 container, 4 oz'],
    ['1 fl oz (NFS)', '1 fl oz'],
    ['1 oz, cooked', '1 oz, cooked'],
    ['1 medium or regular slice', '1 medium or regular slice'],
  ])('writes the measure “%s” as “%s”', (label, expected) => {
    expect(readableMeasure(label)).toBe(expected);
  });

  it('has no measure with a bracket, where its weight follows in one, and none twice for one food', () => {
    expect(rows.length).toBeGreaterThan(2000);
    for (const [fdcId] of rows) {
      const labels = catalog.findById(Number(fdcId))?.portions.map(({ label }) => label) ?? [];
      expect(labels.filter((label) => /[()]|^1 \d/.test(label)), String(fdcId)).toEqual([]);
      expect(new Set(labels).size, String(fdcId)).toBe(labels.length);
    }
  });

  it('still returns partial matches when one word is unknown', () => {
    expect(names('zzzz salmon').length).toBeGreaterThan(0);
  });

  it('returns nothing for blank or meaningless queries', () => {
    expect(names('  ')).toEqual([]);
    expect(names('qqqqq')).toEqual([]);
  });

  // What a user is offered first is what most of them will take.
  it.each([
    // One of it, and the usual one of several sizes.
    ['banana', '1 banana'],
    ['apple', '1 medium'],
    ['orange', '1 fruit'],
    ['tomato', '1 whole'],
    ['egg', '1 egg'],
    ['bagel', '1 regular'],
    ['doughnut', '1 doughnut'],
    ['peanut butter sandwich', '1 sandwich'],
    // A piece of it.
    ['white bread', '1 medium or regular slice'],
    ['salmon', '1 small/regular fillet'],
    ['canned tuna', '1 standard can'],
    ['ice cream', '1 scoop'],
    ['watermelon', '1 medium wedge/slice'],
    // What nobody counts.
    ['chickpeas', '1 cup'],
    ['strawberries', '1 cup'],
    ['rice', '1 cup, cooked'],
    ['milk', '1 cup'],
    ['almonds', '1 oz'],
    ['olive oil', '1 tablespoon'],
    ['mayonnaise', '1 tablespoon'],
    ['sugar', '1 teaspoon'],
    ['beer', '1 can or bottle, 12 fl oz'],
    // The only measure there is, however big, and none at all.
    ['banana split', '1 banana split'],
    ['raw lentils', '100 g'],
  ])('starts “%s” from %s', (query, expected) => {
    expect(catalog.search(query, 1).map((food) => defaultPortion(food).label)).toEqual([expected]);
  });

  it('has physically possible values throughout', () => {
    for (const food of catalog.search('raw', 5000)) {
      const { kcal, protein, carbs, fat } = food.per100g;
      expect(kcal, food.name).toBeLessThanOrEqual(902);
      expect(protein + carbs + fat, food.name).toBeLessThanOrEqual(105);
    }
  });
});
