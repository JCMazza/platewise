import { z } from 'zod';
import { foodItemSchema } from '../meals/food-item';

export const MAX_SCAN_IMAGES = 6;
/** Base64 length of roughly 1.5 MB, comfortably above a 1280 px JPEG. */
const MAX_IMAGE_BASE64_LENGTH = 2_000_000;

export const scanKindSchema = z.enum(['photo', 'screenshot', 'video']);
export type ScanKind = z.infer<typeof scanKindSchema>;

export const scanImageSchema = z.object({
  mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  data: z.base64().min(1).max(MAX_IMAGE_BASE64_LENGTH),
});
export type ScanImage = z.infer<typeof scanImageSchema>;

export const scanRequestSchema = z.object({
  kind: scanKindSchema,
  /** One photo or screenshot, or still frames sampled from a video in chronological order. */
  images: z.array(scanImageSchema).min(1).max(MAX_SCAN_IMAGES),
  note: z.string().trim().max(500).optional(),
});
export type ScanRequest = z.infer<typeof scanRequestSchema>;

export const describeRequestSchema = z.object({ text: z.string().trim().min(1).max(1000) });
export type DescribeRequest = z.infer<typeof describeRequestSchema>;

/** How many foods a meal can have to be corrected in words. */
export const MAX_REVISED_ITEMS = 30;

export const reviseRequestSchema = z.object({
  items: z.array(foodItemSchema).min(1).max(MAX_REVISED_ITEMS),
  instruction: z.string().trim().min(1).max(500),
});
export type ReviseRequest = z.infer<typeof reviseRequestSchema>;

/** The one thing that would change the estimate most. An answer is sent back as a revision. */
export const clarificationSchema = z.object({
  question: z.string().min(1).max(200),
  options: z.array(z.string().min(1).max(60)).min(2).max(4),
});
export type Clarification = z.infer<typeof clarificationSchema>;

/** An analysis is only ever a draft: the user reviews it before anything is logged. */
export const mealDraftSchema = z.object({
  title: z.string(),
  items: z.array(foodItemSchema),
  clarification: clarificationSchema.optional(),
  /** True when the server runs without a model key and returned sample data. */
  demo: z.boolean(),
});
export type MealDraft = z.infer<typeof mealDraftSchema>;
