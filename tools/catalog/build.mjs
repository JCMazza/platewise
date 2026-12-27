// Compiles raw FoodData Central records into the compact catalogue that both the
// API and the app ship with. Accepts search pages (./raw/*.json) and the full JSON
// downloads from https://fdc.nal.usda.gov/download-datasets
//
// The bundled catalogue is the survey list of October 2024, unpacked from
// FoodData_Central_survey_food_json_2024-10-31.zip, and the ingredients that
// `node fetch.mjs` saves. Of two foods with the same name the first file wins:
//
//   node tools/catalog/build.mjs <folder>/surveyDownload.json tools/catalog/raw/ingredients.json
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const RAW_DIR = new URL('./raw/', import.meta.url);
const OUTPUT = new URL('../../packages/core/src/catalog/usda.data.json', import.meta.url);

const NUTRIENT = { protein: ['203'], fat: ['204'], carbs: ['205', '205.2'], fiber: ['291'], kcal: ['208', '958', '957'] };
const MAX_PORTIONS = 5;
const UNHELPFUL_PORTION = /not specified|guideline|undetermined/i;

const round = (value) => Math.round(value * 10) / 10;

function readNutrient(record, numbers) {
  for (const number of numbers) {
    for (const entry of record.foodNutrients ?? []) {
      const entryNumber = entry.nutrientNumber ?? entry.nutrient?.number ?? entry.number;
      const value = entry.value ?? entry.amount;
      if (String(entryNumber) === number && Number.isFinite(value)) return value;
    }
  }
  return undefined;
}

function readPortions(record) {
  const seen = new Set();
  const portions = [];
  for (const measure of record.foodMeasures ?? record.foodPortions ?? []) {
    const amount = measure.amount ?? 1;
    const unit = measure.measureUnit?.name === 'undetermined' ? '' : (measure.measureUnit?.name ?? '');
    const label = (
      measure.disseminationText ??
      measure.portionDescription ??
      [amount, unit, measure.modifier].filter(Boolean).join(' ')
    ).trim();
    const grams = measure.gramWeight;
    if (!label || !(grams > 0) || UNHELPFUL_PORTION.test(label) || seen.has(label)) continue;
    seen.add(label);
    portions.push([label, round(grams)]);
  }
  return portions.slice(0, MAX_PORTIONS);
}

function compile(record) {
  const protein = readNutrient(record, NUTRIENT.protein);
  const fat = readNutrient(record, NUTRIENT.fat);
  const carbs = readNutrient(record, NUTRIENT.carbs);
  if (protein === undefined || fat === undefined || carbs === undefined) return undefined;
  const kcal = readNutrient(record, NUTRIENT.kcal) ?? protein * 4 + carbs * 4 + fat * 9;
  const fiber = readNutrient(record, NUTRIENT.fiber) ?? 0;
  // Carbohydrate "by difference" can come out slightly negative for lean meats.
  const macros = [protein, carbs, fat, fiber].map((value) => round(Math.max(0, value)));
  return [record.fdcId, record.description.trim(), Math.round(kcal), ...macros, readPortions(record)];
}

async function readRecords(path) {
  const parsed = JSON.parse(await readFile(path, 'utf8'));
  return Array.isArray(parsed) ? parsed : Object.values(parsed).flat();
}

const extra = process.argv.slice(2);
const inputs = extra.length > 0 ? extra : (await readdir(RAW_DIR)).sort().map((name) => new URL(name, RAW_DIR));
const byName = new Map();
let skipped = 0;
for (const input of inputs) {
  for (const record of await readRecords(input)) {
    const row = compile(record);
    if (!row) skipped += 1;
    else if (!byName.has(row[1].toLowerCase())) byName.set(row[1].toLowerCase(), row);
  }
}
const rows = [...byName.values()].sort((a, b) => a[0] - b[0]);
await writeFile(OUTPUT, `[\n${rows.map((row) => JSON.stringify(row)).join(',\n')}\n]\n`);
console.log(`${rows.length} foods written to ${fileURLToPath(OUTPUT)} (${skipped} without macros skipped)`);
