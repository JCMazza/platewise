import { z } from 'zod';

/** A quantity we are unsure about. `likely` is what gets logged; the bounds are shown to the user. */
export const estimateSchema = z
  .object({
    low: z.number().nonnegative(),
    likely: z.number().nonnegative(),
    high: z.number().nonnegative(),
  })
  .refine(({ low, likely, high }) => low <= likely && likely <= high, {
    error: 'Expected low <= likely <= high',
  });

export type Estimate = z.infer<typeof estimateSchema>;

export function exactly(value: number): Estimate {
  return { low: value, likely: value, high: value };
}

export function isExact({ low, high }: Estimate): boolean {
  return low === high;
}

/** Orders and clamps numbers that came from a model, which may return them inconsistently. */
export function toEstimate(low: number, likely: number, high: number): Estimate {
  const [first, second, third] = [low, likely, high]
    .map((value) => (Number.isFinite(value) ? Math.max(0, value) : 0))
    .sort((a, b) => a - b) as [number, number, number];
  return { low: first, likely: second, high: third };
}

export function scaleEstimate({ low, likely, high }: Estimate, factor: number): Estimate {
  return { low: low * factor, likely: likely * factor, high: high * factor };
}

/**
 * Adds estimates whose errors are independent. Spreads combine in quadrature: adding every
 * worst case together would overstate the uncertainty of a plate with many items.
 */
export function sumEstimates(estimates: readonly Estimate[]): Estimate {
  let likely = 0;
  let below = 0;
  let above = 0;
  for (const estimate of estimates) {
    likely += estimate.likely;
    below += (estimate.likely - estimate.low) ** 2;
    above += (estimate.high - estimate.likely) ** 2;
  }
  return { low: Math.max(0, likely - Math.sqrt(below)), likely, high: likely + Math.sqrt(above) };
}
