import { SqliteMealRepository } from '@/data/meal-repository';
import { DEFAULT_SETTINGS, SqliteSettingsRepository } from '@/data/settings-repository';
import { migrate } from '@/data/sql-database';
import { meal, testDatabase } from './support/fakes';

describe('SqliteMealRepository', () => {
  const setUp = async () => {
    const database = await testDatabase();
    return { database, meals: new SqliteMealRepository(database) };
  };

  it('returns what was saved, including the photo', async () => {
    const { meals } = await setUp();
    const saved = meal('a', { photo: 'a.jpg' });
    await meals.save(saved);
    expect(await meals.find('a')).toEqual(saved);
  });

  it('replaces a meal that is saved again and keeps when it was created', async () => {
    const { meals } = await setUp();
    await meals.save(meal('a'));
    await meals.save(meal('a', { title: 'Renamed', day: '2026-12-22', createdAt: '2027-01-01T00:00:00.000Z' }));
    expect(await meals.all()).toMatchObject([{ title: 'Renamed', day: '2026-12-22', createdAt: '2026-12-23T12:00:00.000Z' }]);
  });

  it('selects days inclusively', async () => {
    const { meals } = await setUp();
    for (const day of ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']) await meals.save(meal(day, { day }));
    expect((await meals.forDays('2026-12-22', '2026-12-23')).map(({ id }) => id)).toEqual(['2026-12-22', '2026-12-23']);
  });

  it('lists each recent title once, newest first, and treats search text literally', async () => {
    const { meals } = await setUp();
    await meals.save(meal('1', { title: 'Oats', createdAt: '2026-12-20T08:00:00.000Z' }));
    await meals.save(meal('2', { title: 'oats', createdAt: '2026-12-21T08:00:00.000Z' }));
    await meals.save(meal('3', { title: '100% rye', createdAt: '2026-12-22T08:00:00.000Z' }));
    expect((await meals.recent(10)).map(({ id }) => id)).toEqual(['3', '2']);
    expect((await meals.recent(10, '%')).map(({ id }) => id)).toEqual(['3']);
    expect((await meals.recent(10, 'OAT')).map(({ id }) => id)).toEqual(['2']);
  });

  it('lists as many recent titles as asked for, each as it was the last time', async () => {
    const { meals } = await setUp();
    // Saved in another order than they were eaten in.
    await meals.save(meal('2', { title: 'Oats', slot: 'snack', day: '2026-12-21', createdAt: '2026-12-21T08:00:00.000Z', photo: '2.jpg' }));
    await meals.save(meal('1', { title: 'Oats', slot: 'breakfast', day: '2026-12-20', createdAt: '2026-12-20T08:00:00.000Z', photo: '1.jpg' }));
    await meals.save(meal('4', { title: 'Rye', createdAt: '2026-12-19T08:00:00.000Z' }));
    await meals.save(meal('3', { title: 'Soup', createdAt: '2026-12-22T08:00:00.000Z' }));
    expect(await meals.recent(2)).toEqual([
      meal('3', { title: 'Soup', createdAt: '2026-12-22T08:00:00.000Z' }),
      meal('2', { title: 'Oats', slot: 'snack', day: '2026-12-21', createdAt: '2026-12-21T08:00:00.000Z', photo: '2.jpg' }),
    ]);
  });

  it('goes through the diary once for the recent titles, however long it is', async () => {
    const { database, meals } = await setUp();
    const all = jest.spyOn(database, 'all');
    await meals.recent(5, 'oats');
    const [sql, params] = all.mock.lastCall!;
    const steps = (await database.all<{ detail: string }>(`EXPLAIN QUERY PLAN ${sql}`, params)).map(({ detail }) => detail);
    expect(steps.filter((step) => step.startsWith('SCAN meals'))).toHaveLength(1);
    // Such a subquery runs anew for every meal.
    expect(steps.filter((step) => step.includes('CORRELATED'))).toEqual([]);
  });

  it('skips an unreadable row instead of losing the diary', async () => {
    const { database, meals } = await setUp();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await meals.save(meal('good'));
    await meals.save(meal('bad'));
    await database.run("UPDATE meals SET items = '{' WHERE id = 'bad'");
    expect((await meals.all()).map(({ id }) => id)).toEqual(['good']);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('deletes one meal and leaves the others, then all of them', async () => {
    const { meals } = await setUp();
    for (const id of ['a', 'b', 'c']) await meals.save(meal(id));
    await meals.delete('b');
    expect((await meals.all()).map(({ id }) => id)).toEqual(['a', 'c']);
    await meals.deleteAll();
    expect(await meals.all()).toEqual([]);
  });
});

describe('SqliteSettingsRepository', () => {
  it('starts with defaults, stores changes and resets', async () => {
    const settings = new SqliteSettingsRepository(await testDatabase());
    expect(await settings.load()).toEqual(DEFAULT_SETTINGS);
    await settings.save({ ...DEFAULT_SETTINGS, ageGate: 'adult', hideNumbers: true });
    expect(await settings.load()).toMatchObject({ ageGate: 'adult', hideNumbers: true });
    await settings.reset();
    expect(await settings.load()).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps the good values when one is damaged', async () => {
    const database = await testDatabase();
    await database.run("INSERT INTO settings (key, value) VALUES ('app', ?)", [
      JSON.stringify({ ageGate: 'adult', target: { kcal: 'many' } }),
    ]);
    expect(await new SqliteSettingsRepository(database).load()).toMatchObject({ ageGate: 'adult', target: null });
  });
});

it('does not migrate a database that is up to date', async () => {
  const database = await testDatabase();
  await expect(migrate(database)).resolves.toBeUndefined();
});
