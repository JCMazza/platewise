import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { MealRepository } from '@/data/meal-repository';
import { toCsv } from './diary-csv';

/** The byte order mark. Without it Excel takes the file for an older encoding and garbles every accent. */
const UTF8_MARK = '\uFEFF';

export async function exportDiary(meals: MealRepository): Promise<void> {
  const file = new File(Paths.cache, 'platewise-diary.csv');
  if (file.exists) file.delete();
  await file.write(UTF8_MARK + toCsv(await meals.all()));
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' });
}
