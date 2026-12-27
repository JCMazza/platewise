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

/** A USDA name or measure without its database jargon: "Milk, NFS" reads "Milk", and "1 fl oz (NFS)" reads "1 fl oz". */
export function readableName(name: string): string {
  return name
    .replace(UNSPECIFIED, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * What a measure is called on a button, where its weight follows in brackets: "1/2 chicken (yield after cooking, bone
 * removed)" reads "1/2 chicken", "1 cup (8 fl oz)" reads "1 cup, 8 fl oz", and "1 100 calorie package" reads
 * "1 package, 100 calories". Behind the brackets stands the weight, so a measure never begins with two numbers in a row.
 */
export function readableMeasure(label: string): string {
  return readableName(label)
    .replace(/ \(yield after cooking[^)]*\)/, '')
    .replace(/ \(([^)]*)\)/g, ', $1')
    .replace(/^1 (\d+)[ -]calorie (.+)$/, '1 $2, $1 calories')
    .replace(/^1 (\d+)-inch (.+)$/, '1 $2, $1 inch')
    .replace(/^1 ([\d/-]+") dia\b.*$/, '1 piece, $1 across')
    .replace(/^1 ([\d.]+ (?:fl )?oz) (.+)$/, '1 $2, $1');
}

/** What a serving comes to for most foods. */
const SERVING_KCAL = 150;
/** Vegetables, soup and coffee hold far less, however much of them there is. Counted as if they held this much, a serving of them is a bowl or a big cup. */
const LIGHT_KCAL_PER_100G = 60;
/** Half a litre of a soft drink still counts as a serving, a head of lettuce does not. */
const MAX_SERVING_GRAMS = 525;
/** More than this is rarely meant when there is a smaller measure: a cup of sugar, a cup of nuts. */
const MAX_SERVING_KCAL = 650;
/** What is smaller than this comes in handfuls: a pea, a nut, a strawberry. */
const MIN_PIECE = { grams: 30, kcal: 60 };

/** What is measured with a spoon is eaten by the spoon: oil, jam, a sauce. */
const SPOON = /\b(?:tablespoon|teaspoon)\b/;
/** Other measures of volume and weight, and what a shop packs. Nobody thinks of a banana by the cup. */
const NOT_A_PIECE = /\b(?:cup|oz|container|package|packet|pouch|bag|box|order|serving)\b/;
/** Words that tell a bigger one from a smaller one or from a part, and say nothing else. */
const SIZE_WORDS = new Set(['small', 'medium', 'large', 'extra', 'regular', 'any', 'size', 'whole', 'fruit', 'item']);
/** Of several sizes the one in the middle. Ice cream comes in scoops. */
const USUAL_SIZE = /\b(?:medium|regular|standard|scoop)\b/;

/**
 * The amount to start from when a food is picked by hand. The database lists portions in no useful order, from one
 * almond to a whole melon. People count what they can count, so one of the food comes first (a banana, an egg, a
 * medium apple), then a piece of it (a slice, a fillet), then a spoonful. Otherwise it is the measure closest to a serving.
 */
export function defaultPortion({ name, per100g, portions }: Pick<CatalogFood, 'name' | 'per100g' | 'portions'>): Portion {
  const kcal = ({ grams }: Portion) => (per100g.kcal * grams) / 100;
  // By how many times it is off: one pea is much further from a serving than two cups of peas.
  const distance = ({ grams }: Portion) => Math.abs(Math.log((Math.max(per100g.kcal, LIGHT_KCAL_PER_100G) * grams) / 100 / SERVING_KCAL));
  const foodWords = new Set(toWords(name));
  const rank = (portion: Portion) => {
    const { label, grams } = portion;
    if (kcal(portion) > MAX_SERVING_KCAL) return 6;
    if (SPOON.test(label)) return 4;
    if (NOT_A_PIECE.test(label) || (grams < MIN_PIECE.grams && kcal(portion) < MIN_PIECE.kcal)) return 5;
    const isOneOfIt = label.startsWith('1 ') && toWords(label.slice(2)).every((word) => foodWords.has(word) || SIZE_WORDS.has(word));
    return (isOneOfIt ? 0 : 2) + (USUAL_SIZE.test(label) ? 0 : 1);
  };
  const [best] = portions
    .filter(({ grams }) => grams <= MAX_SERVING_GRAMS)
    .sort((a, b) => rank(a) - rank(b) || distance(a) - distance(b) || a.label.length - b.label.length);
  return best ?? { label: '100 g', grams: 100 };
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
  /** The everyday form of a food: see `GENERIC`. */
  isGeneric: boolean;
}

/** Everyday words that USDA descriptions spell differently, in singular form. */
const SYNONYMS: Record<string, string> = {
  aubergine: 'eggplant',
  beetroot: 'beets',
  coke: 'soft drink cola',
  cola: 'soft drink cola',
  cornflake: 'corn flakes',
  courgette: 'summer squash green',
  crisp: 'potato chips',
  donut: 'doughnut',
  fry: 'french fries',
  garbanzo: 'chickpeas',
  hotdog: 'hot dog',
  mayo: 'mayonnaise',
  mince: 'ground beef',
  omelette: 'omelet',
  porridge: 'oatmeal',
  prawn: 'shrimp',
  rocket: 'arugula',
  soda: 'soft drink',
  spaghetti: 'pasta',
  tofu: 'soybean curd',
  wholemeal: 'whole wheat',
  yoghurt: 'yogurt',
  zucchini: 'summer squash green',
};
/**
 * What a word means when it is all that was typed, in singular form. Beside other words it is part of another food: "tea" is
 * black tea and "ginger tea" is not, "toast" is bread and "French toast" is not.
 */
const ON_ITS_OWN: Record<string, string> = {
  cake: 'cake cupcake',
  chip: 'potato chips',
  chocolate: 'chocolate candy',
  granola: 'cereal granola',
  lasagna: 'lasagna meat',
  melon: 'honeydew melon',
  omelet: 'egg omelet scrambled',
  omelette: 'egg omelet scrambled',
  tea: 'tea hot leaf black',
  toast: 'bread toasted',
  walnut: 'walnuts excluding honey roasted',
};
const FILLER = new Set(['a', 'an', 'and', 'of', 'the', 'with', 'in', 'on', 'some', 'or', 'to', 'as']);
/** Marks the everyday form of a food ("Rice, white, cooked, as ingredient"), the best guess when the query says no more. */
const GENERIC = new Set(['nfs', 'raw', 'cooked', 'plain', 'regular', 'whole', 'brewed', 'leaf']);
/** What "whole" says of an egg or of milk, it does not say in front of these: whole wheat is one kind of flour among others. */
const WHOLE_KINDS = new Set(['wheat', 'grain']);
/** Ordinary ways to serve a food and places to get it. Unlike other words nobody asked for, they say nothing against it. */
const NEUTRAL = new Set(['baked', 'broiled', 'roasted', 'skin', 'eaten', 'from', 'restaurant', 'fast', 'food']);
/** Forms that are rarely meant unless the query says so. */
const UNUSUAL = new Set(['baby', 'canned', 'ground', 'imitation', 'infant', 'meatless', 'pickled', 'substitute']);
/** Foods that are eaten cooked, so that "raw" is not their everyday form. */
const EATEN_COOKED = new Set(['beef', 'chicken', 'duck', 'fish', 'lamb', 'lentil', 'pork', 'rice', 'shrimp', 'turkey', 'veal']);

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

/** Hardly any name has an accent, and on Android the engine has to ask the system to take one off, which adds up over thousands of names. */
const withoutAccents = (text: string) => (/[\u0080-\uffff]/.test(text) ? text.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : text);

function toWords(text: string): string[] {
  return withoutAccents(text.toLowerCase())
    .split(/[^a-z0-9%]+/)
    .filter((word) => word && !FILLER.has(word))
    .map(singular);
}

/** The words of a food name that matter for ranking. */
function toFoodWords(name: string): string[] {
  const words = toWords(name.replace(UNSPECIFIED, ', nfs').replace(/, from raw$/, ''));
  return words.some((word) => EATEN_COOKED.has(word)) ? words.map((word) => (word === 'raw' ? UNCOOKED : word)) : words;
}

const namesEverydayForm = (words: readonly string[]) =>
  words.some((word, index) => GENERIC.has(word) && !(word === 'whole' && WHOLE_KINDS.has(words[index + 1] ?? '')));

interface Query {
  words: string[];
  /** Added to complete matches of a translated query: USDA's own name for the food should win. */
  bonus: number;
}

/** The query as typed, plus its USDA wording when that differs. */
function toQueries(query: string): Query[] {
  const typed = [...new Set(toWords(query))];
  if (typed.length === 0) return [];
  const synonym = (word: string) => (typed.length === 1 ? ON_ITS_OWN[word] : undefined) ?? SYNONYMS[word] ?? word;
  const translated = typed.flatMap((word) => toWords(synonym(word)));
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

function score({ words: queryWords, bonus }: Query, { leadingParts, words, isGeneric }: IndexedFood): number {
  const matches = queryWords.map((queryWord) => wordScore(queryWord, words));
  const matched = matches.filter((value) => value > 0).length;
  if (matched === 0) return 0;

  const coverage = matched / queryWords.length;
  const quality = matches.reduce((sum, value) => sum + value, 0) / queryWords.length;
  const [first = 0, second = 0] = leadingParts.map((part) => partCoverage(queryWords, part));
  const leading = Math.max(first, second * 0.9);
  const unmentioned = words.filter((word) => !queryWords.includes(word) && !GENERIC.has(word) && !NEUTRAL.has(word));
  const unusual = unmentioned.filter((word) => UNUSUAL.has(word) || (word === UNCOOKED && !queryWords.includes('raw'))).length;
  // A name with nothing more in it than what was typed is as plain as one that says so.
  const generic = isGeneric || unmentioned.length === 0 ? 0.1 : 0;
  // Coverage dominates; words nobody asked for push composite dishes below the plain food.
  const distraction = Math.min(unmentioned.length, 10) * 0.08 + unusual * 0.2;
  return coverage * coverage * (quality + leading) + (coverage === 1 ? bonus : 0) + generic - distraction;
}

export function createCatalog(foods: readonly CatalogFood[]): FoodCatalog {
  const byId = new Map(foods.map((food) => [food.fdcId, food]));
  /** Taking thousands of names apart takes a phone a moment, so that waits for the first search and does not hold up the start of the app. */
  let index: IndexedFood[] | undefined;
  const readNames = () =>
    foods.map((food) => {
      const words = toFoodWords(food.name);
      return { food, leadingParts: food.name.split(',').slice(0, 2).map(toWords), words, isGeneric: namesEverydayForm(words) };
    });

  return {
    findById: (fdcId) => byId.get(fdcId),
    search(query, limit = 20) {
      const queries = toQueries(query);
      if (queries.length === 0) return [];
      const found = new Map<string, CatalogFood>();
      index ??= readNames();
      index
        .map((entry) => ({ food: entry.food, score: Math.max(...queries.map((candidate) => score(candidate, entry))) }))
        .filter((result) => result.score > 0.1)
        .sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length)
        .forEach(({ food }) => {
          // "Rice, white, cooked, NS as to fat" and "Rice, white, cooked, as ingredient" read the same without the jargon.
          const name = readableName(food.name);
          if (!found.has(name)) found.set(name, food);
        });
      return [...found.values()].slice(0, limit);
    },
  };
}
