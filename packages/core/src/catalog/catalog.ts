import type { Portion } from '../meals/food-item';
import type { Nutrients } from '../nutrition/nutrients';

export interface CatalogFood {
  fdcId: number;
  name: string;
  per100g: Nutrients;
  portions: Portion[];
}

/** USDA's notes that a detail was not recorded: "NFS" and "NS as to part". They mean the everyday form of the food. */
const UNSPECIFIED = /,?\s*\b(?:NFS\b|NS as to [^,]+|as ingredient\b)/g;

/** A USDA name or measure without its database jargon: "Milk, NFS" reads "Milk". */
export function readableName(name: string): string {
  return name.replace(UNSPECIFIED, '').replace(/\s+/g, ' ').trim();
}

const TYPICAL_SERVING_KCAL = 150;
const MAX_SERVING_GRAMS = 500;

/**
 * The amount to start from when a food is picked by hand. The database lists portions in no
 * useful order, from one almond to a whole melon, so this takes the one closest to a normal serving.
 */
export function defaultPortion({ per100g, portions }: Pick<CatalogFood, 'per100g' | 'portions'>): Portion {
  const distance = ({ grams }: Portion) => Math.abs((per100g.kcal * grams) / 100 - TYPICAL_SERVING_KCAL);
  const usable = portions.filter(({ grams }) => grams <= MAX_SERVING_GRAMS);
  const [closest] = [...usable].sort((a, b) => distance(a) - distance(b));
  return closest ?? { label: '100 g', grams: 100 };
}

export interface FoodCatalog {
  search(query: string, limit?: number): CatalogFood[];
  findById(fdcId: number): CatalogFood | undefined;
}

interface IndexedFood {
  food: CatalogFood;
  /**
   * Words of the first two comma-separated parts. USDA names put the food itself there, either
   * first ("Egg, whole, raw") or after its group ("Fish, salmon, raw").
   */
  leadingParts: string[][];
  words: string[];
}

/** Everyday words that USDA descriptions spell differently, in singular form. */
const SYNONYMS: Record<string, string> = {
  aubergine: 'eggplant',
  beetroot: 'beets',
  courgette: 'summer squash green',
  fry: 'french fries',
  garbanzo: 'chickpeas',
  porridge: 'oatmeal',
  prawn: 'shrimp',
  rocket: 'arugula',
  wholemeal: 'whole wheat',
  yoghurt: 'yogurt',
  zucchini: 'summer squash green',
};
const FILLER = new Set(['a', 'an', 'and', 'of', 'the', 'with', 'in', 'on', 'some', 'or', 'to', 'as']);
/** Marks the everyday form of a food ("Rice, white, cooked, as ingredient"), the best guess when the query says no more. */
const GENERIC = new Set(['nfs', 'raw', 'cooked', 'plain', 'whole', 'brewed']);
/** Ordinary ways to serve a food. Unlike other words nobody asked for, they say nothing against it. */
const NEUTRAL = new Set(['baked', 'broiled', 'roasted', 'skin', 'eaten']);
/** Forms that are rarely meant unless the query says so. */
const UNUSUAL = new Set(['baby', 'canned', 'ground', 'imitation', 'infant', 'meatless', 'pickled', 'substitute']);
/** Foods that are eaten cooked, so that "raw" is not their everyday form. */
const EATEN_COOKED = new Set(['beef', 'chicken', 'duck', 'fish', 'lamb', 'pork', 'shrimp', 'turkey', 'veal']);

/** Stands for "raw" in the name of a food that is eaten cooked. */
const UNCOOKED = 'raw!';

/** Plurals of words that already end in -ie, which the general rule would turn into "cooky". */
const IE_PLURAL = /^(brown|calor|cook|hoag|smooth|vegg)ies$/;

function singular(word: string): string {
  if (IE_PLURAL.test(word)) return word.slice(0, -1);
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(ch|sh|x|ss|o)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function toWords(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9%]+/)
    .filter((word) => word && !FILLER.has(word))
    .map(singular);
}

/** The words of a food name that matter for ranking. */
function toFoodWords(name: string): string[] {
  const words = toWords(name.replace(UNSPECIFIED, ', nfs').replace(/, from raw$/, ''));
  return words.some((word) => EATEN_COOKED.has(word)) ? words.map((word) => (word === 'raw' ? UNCOOKED : word)) : words;
}

interface Query {
  words: string[];
  /** Added to complete matches of a translated query: USDA's own name for the food should win. */
  bonus: number;
}

/** The query as typed, plus its USDA wording when that differs. */
function toQueries(query: string): Query[] {
  const typed = [...new Set(toWords(query))];
  if (typed.length === 0) return [];
  const translated = typed.flatMap((word) => toWords(SYNONYMS[word] ?? word));
  const asTyped: Query = { words: typed, bonus: 0 };
  if (translated.join() === typed.join()) return [asTyped];
  return [asTyped, { words: [...new Set(translated)], bonus: 1 }];
}

function wordScore(queryWord: string, words: readonly string[]): number {
  let best = 0;
  for (const word of words) {
    if (word === queryWord || (word === UNCOOKED && queryWord === 'raw')) return 1;
    if (queryWord.length >= 3 && word.startsWith(queryWord)) best = Math.max(best, 0.7);
  }
  return best;
}

/** How much of a name part the query accounts for: 1 for "egg" in "Egg", 0.5 in "Egg burrito". */
function partCoverage(queryWords: readonly string[], part: readonly string[]): number {
  if (part.length === 0) return 0;
  const matched = part.map((word) => Math.max(...queryWords.map((queryWord) => wordScore(queryWord, [word]))));
  return matched.reduce((sum, value) => sum + value, 0) / part.length;
}

function score({ words: queryWords, bonus }: Query, { leadingParts, words }: IndexedFood): number {
  const matches = queryWords.map((queryWord) => wordScore(queryWord, words));
  const matched = matches.filter((value) => value > 0).length;
  if (matched === 0) return 0;

  const coverage = matched / queryWords.length;
  const quality = matches.reduce((sum, value) => sum + value, 0) / queryWords.length;
  const [first = 0, second = 0] = leadingParts.map((part) => partCoverage(queryWords, part));
  const leading = Math.max(first, second * 0.9);
  const unmentioned = words.filter((word) => !queryWords.includes(word) && !GENERIC.has(word) && !NEUTRAL.has(word));
  const unusual = unmentioned.filter((word) => UNUSUAL.has(word) || (word === UNCOOKED && !queryWords.includes('raw'))).length;
  const generic = words.some((word) => GENERIC.has(word)) ? 0.1 : 0;
  // Coverage dominates; words nobody asked for push composite dishes below the plain food.
  const distraction = Math.min(unmentioned.length, 10) * 0.08 + unusual * 0.2;
  return coverage * coverage * (quality + leading) + (coverage === 1 ? bonus : 0) + generic - distraction;
}

export function createCatalog(foods: readonly CatalogFood[]): FoodCatalog {
  const byId = new Map(foods.map((food) => [food.fdcId, food]));
  const index: IndexedFood[] = foods.map((food) => ({
    food,
    leadingParts: food.name.split(',').slice(0, 2).map(toWords),
    words: toFoodWords(food.name),
  }));

  return {
    findById: (fdcId) => byId.get(fdcId),
    search(query, limit = 20) {
      const queries = toQueries(query);
      if (queries.length === 0) return [];
      return index
        .map((entry) => ({ entry, score: Math.max(...queries.map((candidate) => score(candidate, entry))) }))
        .filter((result) => result.score > 0.1)
        .sort((a, b) => b.score - a.score || a.entry.food.name.length - b.entry.food.name.length)
        .slice(0, limit)
        .map((result) => result.entry.food);
    },
  };
}
