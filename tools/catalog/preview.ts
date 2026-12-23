// Prints the top results for a few queries: `pnpm exec tsx tools/catalog/preview.ts rice "fried egg"`
import { usdaCatalog } from '../../packages/core/src/catalog/usda';

for (const query of process.argv.slice(2)) {
  const names = usdaCatalog().search(query, 4).map((food) => `${food.name} (${food.per100g.kcal})`);
  console.log(`${query} => ${names.join(' | ')}`);
}
