import { exportDiary } from '@/services/export-diary';
import type { MealRepository } from '@/data/meal-repository';
import { food, meal } from './support/fakes';

const mockWrite = jest.fn();
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  File: jest.fn(() => ({ exists: false, uri: 'file:///cache/platewise-diary.csv', write: mockWrite })),
}));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn() }));

it('exports a file that says it is UTF-8, so a spreadsheet reads the accents in the names of foods', async () => {
  const diary = [meal('a', { items: [food('1', 'Crème brûlée')] })];
  await exportDiary({ all: async () => diary } as MealRepository);
  const bytes = Buffer.from(String(mockWrite.mock.calls[0]?.[0]), 'utf8');
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(bytes.subarray(3).toString('utf8')).toMatch(/^date,.*\r\n2026-12-23,lunch,Meal a,Crème brûlée,/);
});
