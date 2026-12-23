import { itemNutrients, withKnownWeight } from '@platewise/core';
import { toCsv } from '@/services/diary-csv';
import { HttpMealApi } from '@/services/meal-api';
import { bodyFromForm } from '@/features/target/body-form';
import { describeAmount, formatKcalRange, parseAmount } from '@/ui/format';
import { customItem } from '@/features/draft/draft-store';

import { analysis, food, meal } from './support/fakes';

const respond = (body: unknown, status = 200) => jest.fn(async () => new Response(JSON.stringify(body), { status }));

function apiWith(fetchFn: jest.Mock, consent = true) {
  return new HttpMealApi({ baseUrl: 'https://api.test', deviceId: async () => 'device', hasAiConsent: async () => consent, fetchFn });
}

describe('HttpMealApi', () => {
  it('sends nothing without consent', async () => {
    const fetchFn = respond(analysis([food('a')]));
    const api = apiWith(fetchFn, false);
    await expect(api.describe('rice')).rejects.toMatchObject({ code: 'consent-required' });
    await expect(api.scan({ kind: 'photo', images: [] })).rejects.toMatchObject({ code: 'consent-required' });
    await expect(api.revise([food('a')], 'half')).rejects.toMatchObject({ code: 'consent-required' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('returns a validated draft', async () => {
    const fetchFn = respond(analysis([food('a')]));
    await expect(apiWith(fetchFn).describe('rice')).resolves.toMatchObject({ title: 'Curry' });
    expect(fetchFn).toHaveBeenCalledWith('https://api.test/v1/meals/describe', expect.objectContaining({ body: '{"text":"rice"}' }));
  });

  it('tells apart an offline phone, a stated error and a broken answer', async () => {
    const offline = jest.fn(async () => Promise.reject(new TypeError('Network request failed')));
    await expect(apiWith(offline).describe('x')).rejects.toMatchObject({ code: 'offline' });
    const limited = respond({ error: { code: 'quota-exceeded', message: 'Enough for today' } }, 429);
    await expect(apiWith(limited).describe('x')).rejects.toMatchObject({ code: expect.any(String) });
    await expect(apiWith(respond({ nope: true })).describe('x')).rejects.toMatchObject({ code: 'internal' });
  });
});

describe('CSV export', () => {
  it('has one line per food with quoted text', () => {
    const csv = toCsv([meal('a', { title: 'Fish, "chips"', items: [food('1', 'Cod'), food('2', 'Chips')] })]);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('2026-12-23,lunch,"Fish, ""chips""",Cod,100.0,100.0,5.0,10.0,4.0,1.0,model-estimate');
  });

  it('leaves the weight empty when nobody knows it', () => {
    const pie = customItem('1', 'Pie', { kcal: 650, protein: 0, carbs: 0, fat: 0, fiber: 0 });
    expect(toCsv([meal('a', { title: 'Pie', items: [pie] })])).toContain('Pie,Pie,,650.0');
  });

  it('does not let a food name run as a formula', () => {
    expect(toCsv([meal('a', { title: '=1+1' })])).toContain("'=1+1");
  });
});

it('keeps typed calories when the weight is added later', () => {
  const pie = customItem('1', 'Pie', { kcal: 650, protein: 10, carbs: 0, fat: 0, fiber: 0 });
  expect(describeAmount(pie)).toBe('1 portion');
  const weighed = withKnownWeight(pie, 400);
  expect(describeAmount(weighed)).toBe('400 g');
  expect(itemNutrients(weighed).kcal).toBeCloseTo(650);
});

describe('numbers', () => {
  it.each([['1,5', 1.5], ['.5', 0.5], ['12.', 12], [' 7 ', 7], ['', undefined], ['-1', undefined], ['1.2.3', undefined], ['abc', undefined]])(
    'reads %j',
    (text, expected) => {
      expect(parseAmount(text)).toBe(expected);
    },
  );

  it('shows a range only when there is one', () => {
    expect(formatKcalRange({ low: 100, likely: 100, high: 100 })).toBeUndefined();
    expect(formatKcalRange({ low: 312, likely: 400, high: 508 })).toBe('310–510 kcal');
  });

  it('converts feet, inches and pounds', () => {
    const body = bodyFromForm({ units: 'imperial', age: '30', height: '5', inches: '11', weight: '165' });
    expect(body.heightCm).toBeCloseTo(180.34);
    expect(body.weightKg).toBeCloseTo(74.84);
  });
});
