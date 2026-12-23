// Fetches the raw USDA FoodData Central search pages that `build.mjs` compiles.
// FoodData Central is in the public domain (CC0). Requests that already have a
// saved page are skipped, so a rate-limited run can simply be repeated.
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const KEY = process.env.FDC_API_KEY ?? 'DEMO_KEY';
const RAW_DIR = new URL('./raw/', import.meta.url);

const DISHES = ['Survey (FNDDS)'];
const INGREDIENTS = ['Foundation', 'SR Legacy'];

const PAGES = [
  { id: 'dishes-meals', dataType: DISHES, query: 'pizza burger sandwich burrito taco curry soup salad sushi pasta' },
  { id: 'dishes-protein', dataType: DISHES, query: 'chicken beef pork salmon tuna shrimp egg tofu beans turkey' },
  { id: 'dishes-starch', dataType: DISHES, query: 'rice bread potato noodles oatmeal cereal pancake bagel tortilla couscous' },
  { id: 'dishes-plants', dataType: DISHES, query: 'banana apple orange berries avocado broccoli carrots tomato spinach nuts' },
  { id: 'dishes-extras', dataType: DISHES, query: 'oil butter mayonnaise dressing cheese milk yogurt coffee beer wine juice' },
  { id: 'dishes-sweets', dataType: DISHES, query: 'cake cookie chocolate ice cream chips crackers candy doughnut muffin' },
  { id: 'ingredients', dataType: INGREDIENTS, query: 'raw cooked chicken beef fish rice lentils vegetables fruit oil' },
  // "NFS" (not further specified) marks the generic record for a food, which is
  // the right match when a photo or a short description gives no more detail.
  { id: 'generic', dataType: DISHES, query: 'NFS' },
  { id: 'generic-raw', dataType: DISHES, query: 'raw' },
  { id: 'chicken-steak', dataType: DISHES, query: 'chicken breast thigh steak ground beef grilled baked' },
  { id: 'eggs-oils', dataType: DISHES, query: 'egg whole boiled fried scrambled olive oil butter' },
  { id: 'sides', dataType: DISHES, query: 'rice white cooked potato french fries mashed pasta cooked lentils chickpeas hummus' },
  { id: 'pizza', dataType: DISHES, query: 'pizza' },
  { id: 'drinks', dataType: DISHES, query: 'beer liquor cocktail tea soft drink cola water smoothie' },
  { id: 'wholemeal', dataType: DISHES, query: 'bread whole wheat' },
  { id: 'spreads-soy', dataType: DISHES, query: 'peanut butter hummus tofu' },
  { id: 'sandwiches', dataType: DISHES, query: 'sandwich wrap cheeseburger hot dog' },
];

await mkdir(RAW_DIR, { recursive: true });
const results = await Promise.all(
  PAGES.map(async ({ id, dataType, query }) => {
    const target = new URL(`${id}.json`, RAW_DIR);
    if (existsSync(target)) return `${id}: cached`;
    const response = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${KEY}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, dataType, pageSize: 200, requireAllWords: false }),
      signal: AbortSignal.timeout(50_000),
    });
    if (!response.ok) return `${id}: HTTP ${response.status}`;
    const body = await response.json();
    await writeFile(target, JSON.stringify(body.foods));
    return `${id}: ${body.foods.length} of ${body.totalHits} (requests left ${response.headers.get('x-ratelimit-remaining')})`;
  }),
);
console.log(results.join('\n'), `\nSaved in ${fileURLToPath(RAW_DIR)}`);
