import { z } from 'zod';

const amount = z.number().nonnegative();

/** Energy in kcal; everything else in grams. */
export const nutrientsSchema = z.object({
  kcal: amount,
  protein: amount,
  carbs: amount,
  fat: amount,
  fiber: amount,
});

export type Nutrients = z.infer<typeof nutrientsSchema>;

export const NO_NUTRIENTS: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };

function mapNutrients(nutrients: Nutrients, transform: (value: number) => number): Nutrients {
  return {
    kcal: transform(nutrients.kcal),
    protein: transform(nutrients.protein),
    carbs: transform(nutrients.carbs),
    fat: transform(nutrients.fat),
    fiber: transform(nutrients.fiber),
  };
}

/** Nutrients in `grams` of a food whose composition is given per 100 g. */
export function nutrientsFor(per100g: Nutrients, grams: number): Nutrients {
  return mapNutrients(per100g, (value) => (value * grams) / 100);
}

/** Inverse of {@link nutrientsFor}: used when a user or a label states the amounts for a portion. */
export function per100gFrom(portion: Nutrients, grams: number): Nutrients {
  if (!(grams > 0)) throw new RangeError('A portion must weigh more than 0 g');
  return mapNutrients(portion, (value) => (value * 100) / grams);
}

export function sumNutrients(list: readonly Nutrients[]): Nutrients {
  return list.reduce<Nutrients>(
    (total, next) => ({
      kcal: total.kcal + next.kcal,
      protein: total.protein + next.protein,
      carbs: total.carbs + next.carbs,
      fat: total.fat + next.fat,
      fiber: total.fiber + next.fiber,
    }),
    NO_NUTRIENTS,
  );
}

/** Atwater general factors: the energy the stated macros account for. */
export function kcalFromMacros({ protein, carbs, fat }: Pick<Nutrients, 'protein' | 'carbs' | 'fat'>): number {
  return protein * 4 + carbs * 4 + fat * 9;
}
