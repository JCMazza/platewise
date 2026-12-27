import type { DiaryMeal } from '@/data/meal-repository';
import { draftTitle, hasUnsavedWork, isBlank, renewBlank } from '@/features/draft/draft-store';
import { MealApiError } from '@/services/meal-api';
import { analysis, deferred, food, meal, testServices } from './support/fakes';

const NOW = new Date(2026, 11, 23, 12, 30);
const setUp = () => testServices({ now: () => NOW });
const photo = { kind: 'photo', uri: 'file:///camera.jpg' } as const;

describe('draft store', () => {
  it('scans a photo, lets the user save it and starts afresh', async () => {
    const { draft, api, media, meals } = await setUp();
    api.scan.mockResolvedValue(analysis([food('rice')]));
    await draft.getState().scan(photo, 'fried in butter');
    expect(api.scan).toHaveBeenCalledWith({ kind: 'photo', images: [expect.anything()], note: 'fried in butter' });
    expect(await meals.all()).toEqual([]);

    const saved = await draft.getState().save();
    expect(saved).toMatchObject({ title: 'Curry', slot: 'lunch', day: '2026-12-23', origin: 'photo', photo: `${saved?.id}.jpg` });
    expect(await meals.all()).toEqual([saved]);
    expect(media.keepPhoto).toHaveBeenCalledWith(saved?.id, 'file:///cache/preview.jpg');
    expect(hasUnsavedWork(draft.getState())).toBe(false);
  });

  it('keeps the picture after a failure and retries the same request', async () => {
    const { draft, api } = await setUp();
    api.scan.mockRejectedValueOnce(new MealApiError('offline', 'No connection'));
    await draft.getState().scan(photo, 'note');
    expect(draft.getState()).toMatchObject({ error: { code: 'offline' }, canRetry: true, busy: undefined });
    expect(draft.getState().draft.previewUri).toBeDefined();

    api.scan.mockResolvedValueOnce(analysis([food('rice')]));
    await draft.getState().retry();
    expect(api.scan).toHaveBeenLastCalledWith(expect.objectContaining({ note: 'note' }));
    expect(draft.getState()).toMatchObject({ error: undefined, canRetry: false });
    expect(draft.getState().draft.items).toHaveLength(1);
  });

  describe('with a picture that no food has come of', () => {
    async function scanWithoutAnswer() {
      const fixture = await setUp();
      const { api, draft, media } = fixture;
      const preview = (previewUri: string) => ({ images: [], previewUri });
      media.prepare.mockResolvedValueOnce(preview('file:///cache/first.jpg')).mockResolvedValueOnce(preview('file:///cache/second.jpg'));
      api.scan.mockRejectedValueOnce(new MealApiError('offline', 'No connection')).mockResolvedValue(analysis([food('noodles')]));
      draft.getState().addItem(food('rice'), 'manual');
      await draft.getState().scan(photo);
      expect(draft.getState()).toMatchObject({ canRetry: true, draft: { previewUri: 'file:///cache/first.jpg' } });
      return fixture;
    }

    it('takes the next picture in its place, and not a third one after that', async () => {
      const { draft, media } = await scanWithoutAnswer();
      await draft.getState().scan({ kind: 'screenshot', uri: 'file:///order.png' });
      expect(draft.getState().draft).toMatchObject({ previewUri: 'file:///cache/second.jpg', items: [{ id: 'rice' }, { id: 'noodles' }] });
      await draft.getState().scan(photo);
      const saved = await draft.getState().save();
      expect(media.keepPhoto.mock.calls).toEqual([[saved?.id, 'file:///cache/second.jpg']]);
    });

    it('keeps it for foods that are added by hand', async () => {
      const { draft } = await scanWithoutAnswer();
      draft.getState().addItem(food('tea'), 'search');
      expect(draft.getState().draft.previewUri).toBe('file:///cache/first.jpg');
    });

    it('goes on waiting for another try when a correction is applied, or oil is added to what is there', async () => {
      const { api, draft } = await scanWithoutAnswer();
      api.revise.mockResolvedValue(analysis([food('fried rice')]));
      await draft.getState().revise('it was fried');
      draft.getState().addItem(food('oil'), 'manual', { keepsRetry: true });
      expect(draft.getState()).toMatchObject({ canRetry: true, error: { code: 'offline', during: 'analyzing' }, draft: { items: [{ id: 'fried rice' }, { id: 'oil' }] } });
      await draft.getState().retry();
      expect(draft.getState()).toMatchObject({ canRetry: false, error: undefined, draft: { items: [{ id: 'fried rice' }, { id: 'oil' }, { id: 'noodles' }] } });
    });

    it('is sent once for one press on “Try again”, also while something else is being looked for', async () => {
      const { api, draft } = await scanWithoutAnswer();
      const answer = deferred<ReturnType<typeof analysis>>();
      api.describe.mockReturnValue(answer.promise);
      // The text comes in while the picture is on its second try.
      const sending = Promise.all([draft.getState().retry(), draft.getState().describe('tea'), draft.getState().retry()]);
      answer.resolve(analysis([food('tea')]));
      await sending;
      expect(api.scan).toHaveBeenCalledTimes(2);
      expect(draft.getState().draft.items.map(({ id }) => id)).toEqual(['rice', 'noodles', 'tea']);
    });

    it('takes it back together with the foods that a second try has brought', async () => {
      const { draft } = await scanWithoutAnswer();
      await draft.getState().retry();
      expect(draft.getState()).toMatchObject({ lastAnswer: { added: 1 }, draft: { previewUri: expect.any(String) } });
      draft.getState().undo();
      expect(draft.getState().draft).toMatchObject({ previewUri: undefined, items: [{ id: 'rice' }] });
    });
  });

  it('does not send a picture that was discarded while it was being made ready', async () => {
    const { draft, api, media } = await setUp();
    const ready = deferred<Awaited<ReturnType<typeof media.prepare>>>();
    media.prepare.mockReturnValue(ready.promise);
    const scanning = draft.getState().scan(photo);
    await Promise.resolve();
    draft.getState().startNew();
    ready.resolve({ images: [], previewUri: 'file:///cache/preview.jpg' });
    await scanning;
    expect(api.scan).not.toHaveBeenCalled();
    expect(isBlank(draft.getState())).toBe(true);
    expect(draft.getState().draft.previewUri).toBeUndefined();
  });

  it('takes the picture and the name of the next dish once all foods of the first one were taken out', async () => {
    const { draft, api, media } = await setUp();
    media.prepare.mockResolvedValueOnce({ images: [], previewUri: 'file:///cache/first.jpg' }).mockResolvedValueOnce({ images: [], previewUri: 'file:///cache/second.jpg' });
    api.scan.mockResolvedValueOnce(analysis([food('rice')])).mockResolvedValueOnce(analysis([food('noodles')], { title: 'Noodle soup' }));
    await draft.getState().scan(photo);
    draft.getState().removeItem('rice');
    await draft.getState().scan(photo);
    expect(draft.getState().draft).toMatchObject({ title: 'Noodle soup', previewUri: 'file:///cache/second.jpg', items: [{ id: 'noodles' }] });
  });

  describe('the name that came with an analysis', () => {
    async function scanCurry() {
      const fixture = await setUp();
      fixture.api.describe.mockResolvedValue(analysis([food('chicken')], { title: 'Chicken curry' }));
      fixture.api.revise.mockResolvedValue(analysis([food('tofu')], { title: 'Tofu curry' }));
      await fixture.draft.getState().describe('curry');
      return fixture.draft;
    }

    it('changes with a correction of the foods, and back when that is undone', async () => {
      const draft = await scanCurry();
      await draft.getState().revise('it was tofu');
      expect(draft.getState().draft.title).toBe('Tofu curry');
      draft.getState().undo();
      expect(draft.getState().draft).toMatchObject({ title: 'Chicken curry', items: [{ id: 'chicken' }] });
    });

    it('stays when the server has no new one and the foods are still the same', async () => {
      const { draft, api } = await setUp();
      const chicken = food('chicken', 'Chicken');
      api.describe.mockResolvedValue(analysis([chicken], { title: 'Chicken curry' }));
      await draft.getState().describe('curry');
      // Without an AI key the server cannot name a corrected meal. It lists the foods instead.
      api.revise.mockResolvedValue(analysis([{ ...chicken, grams: { low: 50, likely: 50, high: 50 } }], { title: 'Chicken' }));
      await draft.getState().revise('only half of it');
      expect(draft.getState().draft).toMatchObject({ title: 'Chicken curry', items: [{ grams: { likely: 50 } }] });

      api.revise.mockResolvedValue(analysis([food('tofu', 'Tofu')], { title: 'Tofu' }));
      await draft.getState().revise('it was tofu');
      expect(draft.getState().draft.title).toBe('Tofu');
    });

    it('gives way for good to one that is typed, whether before a correction or after it', async () => {
      const draft = await scanCurry();
      await draft.getState().revise('it was tofu');
      draft.getState().setTitle('Friday dinner');
      draft.getState().undo();
      expect(draft.getState().draft).toMatchObject({ title: 'Friday dinner', items: [{ id: 'chicken' }] });
      await draft.getState().revise('it was tofu');
      expect(draft.getState().draft).toMatchObject({ title: 'Friday dinner', items: [{ id: 'tofu' }] });
    });
  });

  it('goes by the foods of a meal that nobody has named, also when it is opened again or repeated', async () => {
    const { draft } = await setUp();
    draft.getState().addItem(food('rice', 'Rice'), 'search');
    const saved = await draft.getState().save();
    expect(saved?.title).toBe('Rice');
    for (const open of [draft.getState().edit, draft.getState().repeat]) {
      open(saved!);
      draft.getState().addItem(food('beans', 'Beans'), 'search');
      expect(draftTitle(draft.getState().draft)).toBe('Rice and Beans');
    }
    // One that was given stays with the meal.
    draft.getState().repeat({ ...saved!, title: 'Leftovers' });
    draft.getState().addItem(food('beans', 'Beans'), 'search');
    expect(draftTitle(draft.getState().draft)).toBe('Leftovers');
  });

  describe('the name of an earlier meal', () => {
    async function openLeftovers(how: 'repeat' | 'edit') {
      const fixture = await setUp();
      const { draft } = fixture;
      draft.getState()[how](meal('a', { title: 'Leftovers', items: [food('rice', 'Rice'), food('beans', 'Beans')] }));
      const takeOutAll = () => {
        for (const { id } of draft.getState().draft.items) draft.getState().removeItem(id);
      };
      return { ...fixture, takeOutAll };
    }

    it('goes with the last of the foods when the meal is logged again, and what is added next has a name of its own', async () => {
      const { draft, api, takeOutAll } = await openLeftovers('repeat');
      draft.getState().removeItem(draft.getState().draft.items[0]!.id);
      expect(draft.getState().draft).toMatchObject({ title: 'Leftovers', items: [{ name: 'Beans' }] });
      takeOutAll();
      draft.getState().addItem(food('tea', 'Tea'), 'search');
      expect(draftTitle(draft.getState().draft)).toBe('Tea');

      takeOutAll();
      api.describe.mockResolvedValue(analysis([food('noodles')], { title: 'Noodle soup' }));
      await draft.getState().describe('noodles');
      expect(draft.getState().draft.title).toBe('Noodle soup');
    });

    it('stays through a correction of the foods and through undoing it, and still goes with the last of them', async () => {
      const { draft, api, takeOutAll } = await openLeftovers('repeat');
      api.revise.mockResolvedValue(analysis([food('tofu')], { title: 'Tofu bowl' }));
      await draft.getState().revise('it was tofu');
      expect(draft.getState().draft).toMatchObject({ title: 'Leftovers', items: [{ id: 'tofu' }] });
      draft.getState().undo();
      expect(draft.getState().draft).toMatchObject({ title: 'Leftovers', items: [{ name: 'Rice' }, { name: 'Beans' }] });
      takeOutAll();
      expect(draft.getState().draft.title).toBeUndefined();
    });

    it('goes with a correction that leaves no food as well, and is back when that is undone', async () => {
      const { draft, api, takeOutAll } = await openLeftovers('repeat');
      api.revise.mockResolvedValue(analysis([], { title: 'Meal' }));
      await draft.getState().revise('I had nothing after all');
      expect(draft.getState().draft).toMatchObject({ title: undefined, items: [] });
      draft.getState().undo();
      expect(draft.getState().draft).toMatchObject({ title: 'Leftovers', items: [{ name: 'Rice' }, { name: 'Beans' }] });
      takeOutAll();
      expect(draft.getState().draft.title).toBeUndefined();
    });

    it('gives way for good to one that is typed, which stays without any food too', async () => {
      const { draft, api, takeOutAll } = await openLeftovers('repeat');
      draft.getState().setTitle('Friday dinner');
      takeOutAll();
      expect(draft.getState().draft).toMatchObject({ title: 'Friday dinner', items: [] });

      // So does one that is typed after a correction has left no food. Undoing that brings the foods back, and not the name.
      draft.getState().repeat(meal('a', { title: 'Leftovers' }));
      api.revise.mockResolvedValue(analysis([]));
      await draft.getState().revise('I had nothing after all');
      draft.getState().setTitle('Friday dinner');
      draft.getState().undo();
      expect(draft.getState().draft).toMatchObject({ title: 'Friday dinner', items: [{ name: 'a-item' }] });
      takeOutAll();
      expect(draft.getState().draft.title).toBe('Friday dinner');
    });

    it('goes with the last food also when the diary has the meal by then, because it was changed during its save', async () => {
      const { draft, takeOutAll } = await openLeftovers('repeat');
      const saving = draft.getState().save();
      draft.getState().addItem(food('oil'), 'manual');
      const saved = await saving;
      expect(draft.getState().draft).toMatchObject({ mealId: saved?.id, title: 'Leftovers', items: [{ name: 'Rice' }, { name: 'Beans' }, { id: 'oil' }] });
      takeOutAll();
      expect(draft.getState().draft.title).toBeUndefined();
    });

    it('stays without any food when the meal itself was opened to change it', async () => {
      const { draft, takeOutAll } = await openLeftovers('edit');
      takeOutAll();
      expect(draft.getState().draft).toMatchObject({ mealId: 'a', title: 'Leftovers', items: [] });
    });
  });

  it('says how many foods a correction in words can take, and sends none that is too long for the server', async () => {
    const { draft, api } = await setUp();
    for (let no = 0; no <= 30; no += 1) draft.getState().addItem(food(`food-${no}`), 'manual');
    await draft.getState().revise('all of it was fried');
    expect(api.revise).not.toHaveBeenCalled();
    expect(draft.getState()).toMatchObject({ canRetry: false, error: { message: expect.stringContaining('up to 30 foods') } });

    draft.getState().removeItem('food-0');
    api.revise.mockResolvedValue(analysis([food('chips')]));
    await draft.getState().revise('all of it was fried');
    expect(draft.getState()).toMatchObject({ error: undefined, draft: { items: [{ id: 'chips' }] } });
  });

  it('starts a meal without food anew for the time that it is by now, and leaves one with food alone', async () => {
    let time = new Date(2026, 11, 23, 23, 50);
    const { draft } = await testServices({ now: () => time });
    expect(draft.getState().draft).toMatchObject({ day: '2026-12-23', slot: 'snack' });
    time = new Date(2026, 11, 24, 8, 0);
    renewBlank(draft);
    expect(draft.getState().draft).toMatchObject({ day: '2026-12-24', slot: 'breakfast' });

    draft.getState().addItem(food('rice'), 'manual');
    time = new Date(2026, 11, 24, 19, 0);
    renewBlank(draft);
    expect(draft.getState().draft).toMatchObject({ slot: 'breakfast', items: [{ id: 'rice' }] });
  });

  it('drops an answer that arrives after the user started something else', async () => {
    const { draft, api } = await setUp();
    const answer = deferred<ReturnType<typeof analysis>>();
    api.describe.mockReturnValue(answer.promise);
    const pending = draft.getState().describe('rice');
    draft.getState().startNew();
    answer.resolve(analysis([food('rice')]));
    await pending;
    expect(draft.getState().draft.items).toEqual([]);
    expect(draft.getState().busy).toBeUndefined();
  });

  it('adds a second analysis to the first without renaming the meal', async () => {
    const { draft, api } = await setUp();
    api.scan.mockResolvedValue(analysis([food('rice')]));
    api.describe.mockResolvedValue(analysis([food('tea')], { title: 'Tea' }));
    await draft.getState().scan(photo);
    await draft.getState().describe('tea');
    expect(draft.getState().draft).toMatchObject({ title: 'Curry', origin: 'photo', items: [{ id: 'rice' }, { id: 'tea' }] });
  });

  it('keeps both results when a second analysis starts before the first is done', async () => {
    const { draft, api, barcodes } = await setUp();
    const answer = deferred<ReturnType<typeof analysis>>();
    api.scan.mockReturnValue(answer.promise);
    barcodes.find.mockResolvedValue(food('cola'));
    const first = draft.getState().scan(photo);
    const second = draft.getState().barcode('12345678');
    expect(draft.getState().busy).toBe('analyzing');
    answer.resolve(analysis([food('rice')]));
    await Promise.all([first, second]);
    expect(draft.getState().draft.items).toMatchObject([{ id: 'rice' }, { id: 'cola' }]);
    expect(draft.getState().busy).toBeUndefined();
  });

  it('keeps a failed photo retryable while later analyses succeed', async () => {
    const { draft, api, barcodes } = await setUp();
    api.scan.mockRejectedValueOnce(new MealApiError('offline', 'No connection'));
    barcodes.find.mockResolvedValue(food('cola'));
    await Promise.all([draft.getState().scan(photo), draft.getState().barcode('12345678')]);
    expect(draft.getState()).toMatchObject({ canRetry: true, error: { code: 'offline' } });
    api.scan.mockResolvedValueOnce(analysis([food('rice')]));
    await draft.getState().retry();
    expect(draft.getState().draft.items).toMatchObject([{ id: 'cola' }, { id: 'rice' }]);
    expect(draft.getState()).toMatchObject({ canRetry: false, error: undefined });
  });

  it.each([
    ['Toast\nwith eggs', 'Toast with eggs'],
    ['Toast \r\n\r\n  with eggs', 'Toast with eggs'],
    ['Toast\u2028with\u2029eggs', 'Toast with eggs'],
    ['Toast  with eggs', 'Toast  with eggs'],
  ])('has a name of one line, whether it was typed or comes with an answer (%j)', async (given, title) => {
    const { draft, api } = await setUp();
    draft.getState().setTitle(given);
    expect(draft.getState().draft.title).toBe(title);

    draft.getState().startNew();
    api.describe.mockResolvedValueOnce(analysis([food('toast')], { title: given }));
    await draft.getState().describe('toast');
    expect(draft.getState().draft.title).toBe(title);
  });

  it('keeps what waits for a retry when a picture comes that the phone cannot hand over', async () => {
    const { draft, api } = await setUp();
    api.describe.mockRejectedValueOnce(new MealApiError('offline', 'No connection'));
    await draft.getState().describe('rice');
    await draft.getState().scanUnreadable();
    expect(draft.getState()).toMatchObject({ error: { code: 'unreadable-media' }, canRetry: true, busy: undefined });

    api.describe.mockResolvedValueOnce(analysis([food('rice')]));
    await draft.getState().retry();
    expect(draft.getState()).toMatchObject({ error: undefined, canRetry: false, draft: { items: [{ id: 'rice' }] } });
  });

  it('has nothing to retry when the phone could not hand over the only picture', async () => {
    const { draft } = await setUp();
    await draft.getState().scanUnreadable();
    expect(draft.getState()).toMatchObject({ error: { code: 'unreadable-media' }, canRetry: false });
    expect(hasUnsavedWork(draft.getState())).toBe(false);
  });

  it('counts a photo that still waits for a retry as unsaved work', async () => {
    const { draft, api } = await setUp();
    api.scan.mockRejectedValue(new MealApiError('offline', 'No connection'));
    await draft.getState().scan(photo);
    expect(hasUnsavedWork(draft.getState())).toBe(true);
  });

  it('never lets a correction wipe out something added meanwhile', async () => {
    const { draft, api } = await setUp();
    const answer = deferred<ReturnType<typeof analysis>>();
    api.revise.mockReturnValue(answer.promise);
    draft.getState().addItem(food('chicken'), 'manual');
    const pending = draft.getState().revise('it was turkey');
    await Promise.resolve();
    await Promise.resolve();
    draft.getState().addItem(food('oil'), 'manual');
    answer.resolve(analysis([food('turkey')]));
    await pending;
    expect(draft.getState().draft.items).toMatchObject([{ id: 'chicken' }, { id: 'oil' }]);
    expect(draft.getState().canRetry).toBe(true);
  });

  it('applies a correction and can undo it', async () => {
    const { draft, api } = await setUp();
    draft.getState().addItem(food('chicken'), 'manual');
    api.revise.mockResolvedValue(analysis([food('turkey')]));
    await draft.getState().revise('it was turkey');
    expect(draft.getState().draft.items).toMatchObject([{ id: 'turkey' }]);
    draft.getState().undo();
    expect(draft.getState().draft.items).toMatchObject([{ id: 'chicken' }]);
    expect(draft.getState().lastAnswer).toBeUndefined();
  });

  // Each of these is one more thing on the list. Going back to the list from before the correction would take it away without a word.
  it.each<[string, (store: Awaited<ReturnType<typeof setUp>>) => void | Promise<void>, string[]]>([
    ['a food that was added', ({ draft }) => draft.getState().addItem(food('oil'), 'manual'), ['turkey', 'oil']],
    ['a product that was scanned', ({ draft }) => draft.getState().barcode('12345678'), ['turkey', 'cola']],
    ['an amount that was changed', ({ draft }) => draft.getState().updateItem({ ...food('turkey'), name: 'Half a turkey' }), ['turkey']],
    ['a food that was removed', ({ draft }) => draft.getState().removeItem('turkey'), []],
  ])('cannot undo past a later change: %s', async (_change, change, ids) => {
    const store = await setUp();
    const { draft, api, barcodes } = store;
    api.revise.mockResolvedValue(analysis([food('turkey')]));
    barcodes.find.mockResolvedValue(food('cola'));
    draft.getState().addItem(food('chicken'), 'manual');
    await draft.getState().revise('it was turkey');
    await change(store);
    expect(draft.getState().lastAnswer).toBeUndefined();
    draft.getState().undo();
    expect(draft.getState().draft.items.map(({ id }) => id)).toEqual(ids);
  });

  it('takes an analysis back that was added to a meal, with its question and nothing else', async () => {
    const { draft, api } = await setUp();
    const question = (text: string) => ({ clarification: { question: text, options: ['Yes', 'No'] } });
    api.describe.mockResolvedValueOnce(analysis([food('rice')], question('Fried?')));
    await draft.getState().describe('rice');
    // Nothing was there that it could have been added to. Discarding the meal takes it back.
    expect(draft.getState().lastAnswer).toBeUndefined();

    api.describe.mockResolvedValueOnce(analysis([food('tea'), food('milk')], { ...question('Sweet?'), demo: true }));
    await draft.getState().describe('tea with milk');
    expect(draft.getState()).toMatchObject({ lastAnswer: { added: 2 }, draft: { demo: true, ...question('Sweet?') } });
    draft.getState().undo();
    expect(draft.getState()).toMatchObject({ lastAnswer: undefined, draft: { items: [{ id: 'rice' }], demo: false, ...question('Fried?') } });
  });

  it('takes the picture of an analysis back with it, but not one that was there before', async () => {
    const { draft, api } = await setUp();
    api.scan.mockResolvedValueOnce(analysis([food('soup')])).mockResolvedValueOnce(analysis([food('bread')]));
    draft.getState().addItem(food('rice'), 'manual');
    await draft.getState().scan(photo);
    expect(draft.getState().draft.previewUri).toBeDefined();
    draft.getState().undo();
    expect(draft.getState().draft).toMatchObject({ items: [{ id: 'rice' }], previewUri: undefined });

    const withPicture = await setUp();
    withPicture.api.scan.mockResolvedValueOnce(analysis([food('soup')])).mockResolvedValueOnce(analysis([food('bread')]));
    await withPicture.draft.getState().scan(photo);
    await withPicture.draft.getState().scan(photo);
    withPicture.draft.getState().undo();
    expect(withPicture.draft.getState().draft).toMatchObject({ items: [{ id: 'soup' }], previewUri: 'file:///cache/preview.jpg' });
  });

  it('counts what arrives in one wait together, and takes it back together', async () => {
    const { draft, api } = await setUp();
    draft.getState().addItem(food('rice'), 'manual');
    api.describe.mockResolvedValueOnce(analysis([food('tea'), food('milk')]));
    api.scan.mockResolvedValueOnce(analysis([food('soup')]));
    await Promise.all([draft.getState().describe('tea with milk'), draft.getState().scan(photo)]);
    expect(draft.getState().lastAnswer?.added).toBe(3);

    // A wait of its own, about which there was news already.
    api.describe.mockResolvedValueOnce(analysis([food('cake')]));
    await draft.getState().describe('cake');
    expect(draft.getState().lastAnswer?.added).toBe(1);
    draft.getState().undo();
    expect(draft.getState().draft).toMatchObject({ items: [{ id: 'rice' }, { id: 'tea' }, { id: 'milk' }, { id: 'soup' }], previewUri: expect.any(String) });
  });

  it('takes everything from one wait back, the picture as well', async () => {
    const { draft, api } = await setUp();
    draft.getState().addItem(food('rice'), 'manual');
    api.describe.mockResolvedValueOnce(analysis([food('tea')]));
    api.scan.mockResolvedValueOnce(analysis([food('soup')]));
    await Promise.all([draft.getState().describe('tea'), draft.getState().scan(photo)]);
    draft.getState().undo();
    expect(draft.getState().draft).toMatchObject({ items: [{ id: 'rice' }], previewUri: undefined });
  });

  it('never takes back what somebody changed between two answers', async () => {
    const { draft, api } = await setUp();
    draft.getState().addItem(food('rice'), 'manual');
    const soup = deferred<ReturnType<typeof analysis>>();
    api.describe.mockResolvedValueOnce(analysis([food('tea')])).mockReturnValueOnce(soup.promise);
    const tea = draft.getState().describe('tea');
    const waiting = draft.getState().describe('soup');
    await tea;
    draft.getState().updateItem({ ...food('rice'), name: 'Fried rice' });
    soup.resolve(analysis([food('soup')]));
    await waiting;
    expect(draft.getState().lastAnswer?.added).toBe(1);
    draft.getState().undo();
    expect(draft.getState().draft.items).toMatchObject([{ name: 'Fried rice' }, { id: 'tea' }]);
  });

  it('says that a picture is on its way for as long as the first one is being made ready', async () => {
    const { draft, api, media } = await setUp();
    const { prepare } = media;
    const usual = prepare.getMockImplementation()!;
    const ready = deferred<void>();
    prepare.mockImplementation(async (captured) => {
      await ready.promise;
      return usual(captured);
    });
    const answer = deferred<ReturnType<typeof analysis>>();
    api.scan.mockReturnValue(answer.promise);
    const waits: boolean[] = [];
    draft.subscribe(({ awaitsPicture, draft: { previewUri } }) => {
      waits.push(awaitsPicture);
      // Never neither of the two in between: the screen would close the gap and open it again.
      if (waits.includes(true)) expect(awaitsPicture || previewUri !== undefined).toBe(true);
    });
    const scanning = draft.getState().scan(photo);
    await Promise.resolve();
    expect(draft.getState()).toMatchObject({ awaitsPicture: true, busy: 'analyzing' });
    ready.resolve();
    answer.resolve(analysis([food('rice')]));
    await scanning;
    expect(waits).toContain(true);
    expect(draft.getState()).toMatchObject({ awaitsPicture: false, draft: { previewUri: 'file:///cache/preview.jpg' } });

    // The meal has its picture. No room is kept for another one.
    waits.length = 0;
    await draft.getState().scan(photo);
    expect(waits).not.toContain(true);
  });

  it.each(['a picture that cannot be read', 'a meal that was started since'])('no longer waits for a picture after %s', async (reason) => {
    const { draft, media } = await setUp();
    const ready = deferred<never>();
    media.prepare.mockReturnValue(ready.promise);
    const scanning = draft.getState().scan(photo);
    await Promise.resolve();
    expect(draft.getState().awaitsPicture).toBe(true);
    if (reason === 'a meal that was started since') {
      draft.getState().startNew();
      expect(draft.getState().awaitsPicture).toBe(false);
    }
    ready.reject(new Error('This format is not supported'));
    await scanning;
    expect(draft.getState().awaitsPicture).toBe(false);
  });

  it('keeps the words of a correction until they are applied', async () => {
    const { draft, api } = await setUp();
    draft.getState().addItem(food('chicken'), 'manual');
    draft.getState().setCorrection(' It was turkey ');
    api.revise.mockRejectedValueOnce(new MealApiError('offline', 'No connection'));
    await draft.getState().revise('It was turkey');
    expect(draft.getState()).toMatchObject({ canRetry: true, correction: ' It was turkey ' });

    api.revise.mockResolvedValue(analysis([food('turkey')]));
    await draft.getState().retry();
    expect(draft.getState()).toMatchObject({ correction: '', draft: { items: [{ id: 'turkey' }] } });

    // Other words, typed while the first ones were on their way, or an answer to a question of the analysis.
    draft.getState().setCorrection('And twice as much');
    await draft.getState().revise('Was it fried? Yes');
    expect(draft.getState().correction).toBe('And twice as much');
  });

  it('counts words that were not sent as unsaved work, but only where there is a meal they are about', async () => {
    const { draft } = await setUp();
    draft.getState().edit(meal('a'));
    expect(hasUnsavedWork(draft.getState())).toBe(false);
    draft.getState().setCorrection('It was turkey');
    expect(hasUnsavedWork(draft.getState())).toBe(true);
    draft.getState().setCorrection('  ');
    expect(hasUnsavedWork(draft.getState())).toBe(false);

    draft.getState().setCorrection('It was turkey');
    draft.getState().startNew();
    expect(draft.getState().correction).toBe('');
    draft.getState().setCorrection('It was turkey');
    expect(hasUnsavedWork(draft.getState())).toBe(false);
  });

  it('has nothing to save in a saved meal once every change of it is taken back', async () => {
    const { draft, api } = await setUp();
    const saved = meal('a', { title: 'Curry' });
    draft.getState().edit(saved);
    const isUnsaved = () => hasUnsavedWork(draft.getState());

    draft.getState().setTitle('Curr');
    expect(isUnsaved()).toBe(true);
    draft.getState().setTitle('Curry');
    expect(isUnsaved()).toBe(false);
    draft.getState().setSlot('dinner');
    draft.getState().setDay('2026-12-22');
    expect(isUnsaved()).toBe(true);
    draft.getState().setSlot('lunch');
    draft.getState().setDay('2026-12-23');
    expect(isUnsaved()).toBe(false);

    api.revise.mockResolvedValue(analysis([food('turkey')]));
    await draft.getState().revise('it was turkey');
    expect(isUnsaved()).toBe(true);
    draft.getState().undo();
    expect(isUnsaved()).toBe(false);

    api.scan.mockResolvedValue(analysis([food('soup')]));
    await draft.getState().scan(photo);
    expect(isUnsaved()).toBe(true);
    draft.getState().undo();
    expect(isUnsaved()).toBe(false);
  });

  it('marks a meal as a sample when a correction was answered with sample data, until that is undone', async () => {
    const { draft, api } = await setUp();
    draft.getState().addItem(food('chicken'), 'search');
    expect(draft.getState().draft.demo).toBe(false);
    api.revise.mockResolvedValue(analysis([food('chicken')], { demo: true }));
    await draft.getState().revise('it was turkey');
    expect(draft.getState().draft.demo).toBe(true);
    draft.getState().undo();
    expect(draft.getState().draft.demo).toBe(false);
  });

  it('marks a saved meal the same way when it is opened and corrected', async () => {
    const { draft, api } = await setUp();
    draft.getState().edit(meal('a'));
    api.revise.mockResolvedValue(analysis([food('a-item')], { demo: true }));
    await draft.getState().revise('it was more');
    expect(draft.getState().draft.demo).toBe(true);
  });

  it('keeps the mark of a sample analysis through a correction and through undoing it', async () => {
    const { draft, api } = await setUp();
    api.describe.mockResolvedValue(analysis([food('chicken')], { demo: true }));
    api.revise.mockResolvedValue(analysis([food('turkey')]));
    await draft.getState().describe('chicken');
    await draft.getState().revise('it was turkey');
    expect(draft.getState().draft.demo).toBe(true);
    draft.getState().undo();
    expect(draft.getState().draft).toMatchObject({ demo: true, items: [{ id: 'chicken' }] });
  });

  it('saves once when the button is pressed twice', async () => {
    const { draft, meals } = await setUp();
    draft.getState().addItem(food('rice'), 'search');
    await Promise.all([draft.getState().save(), draft.getState().save()]);
    expect(await meals.all()).toHaveLength(1);
  });

  it('holds on to a meal until it is saved and whoever saved it is done with it', async () => {
    const { draft, meals } = await setUp();
    draft.getState().addItem(food('rice'), 'search');
    const isSaved = deferred<DiaryMeal>();
    const diaryIsRead = deferred<void>();
    const saving = draft.getState().save((saved) => {
      isSaved.resolve(saved);
      return diaryIsRead.promise;
    });
    expect(draft.getState().leaving).toBe('saving');
    expect(await meals.all()).toEqual([await isSaved.promise]);
    expect(draft.getState()).toMatchObject({ leaving: 'saving', draft: { items: [{ id: 'rice' }] } });

    const { generation } = draft.getState();
    diaryIsRead.resolve();
    await saving;
    expect(draft.getState()).toMatchObject({ leaving: undefined, generation: generation + 1 });
    expect(isBlank(draft.getState())).toBe(true);
  });

  it('starts the next meal on the day of the one that was saved', async () => {
    const { draft } = await setUp();
    draft.getState().startNew('2026-12-20');
    draft.getState().addItem(food('rice'), 'search');
    await draft.getState().save();
    expect(draft.getState().draft).toMatchObject({ day: '2026-12-20', items: [] });
  });

  it('goes on with what was changed during a save as a change of the saved meal', async () => {
    const { draft, api, media, meals } = await setUp();
    api.scan.mockResolvedValue(analysis([food('rice')]));
    await draft.getState().scan(photo);
    const saving = draft.getState().save();
    draft.getState().addItem(food('oil'), 'manual');
    const saved = await saving;
    expect(await meals.all()).toMatchObject([{ items: [{ id: 'rice' }] }]);
    expect(draft.getState()).toMatchObject({ leaving: undefined, draft: { mealId: saved?.id, photo: saved?.photo, items: [{ id: 'rice' }, { id: 'oil' }] } });
    expect(hasUnsavedWork(draft.getState())).toBe(true);

    // The diary has the meal without it, so taking it out again leaves nothing to save.
    draft.getState().removeItem('oil');
    expect(hasUnsavedWork(draft.getState())).toBe(false);
    draft.getState().addItem(food('oil'), 'manual');

    await draft.getState().save();
    expect(await meals.all()).toEqual([{ ...saved, items: [food('rice'), food('oil')] }]);
    // The picture is with the meal already.
    expect(media.keepPhoto).toHaveBeenCalledTimes(1);
    expect(hasUnsavedWork(draft.getState())).toBe(false);
  });

  it('has nothing to save when a change that was made during a save is taken back', async () => {
    const { draft } = await setUp();
    draft.getState().addItem(food('rice'), 'search');
    draft.getState().setTitle('Lunch');
    const saving = draft.getState().save();
    draft.getState().setTitle('Late lunch');
    await saving;
    expect(hasUnsavedWork(draft.getState())).toBe(true);
    draft.getState().setTitle('Lunch');
    expect(hasUnsavedWork(draft.getState())).toBe(false);
  });

  it.each<[string, (store: Awaited<ReturnType<typeof setUp>>['draft']) => void]>([
    ['a question of the analysis was skipped', (draft) => draft.getState().dismissClarification()],
    [
      'a name was typed and taken out again',
      (draft) => {
        draft.getState().setTitle('S');
        draft.getState().setTitle('');
      },
    ],
    ['the meal it was already was chosen once more', (draft) => draft.getState().setSlot('lunch')],
  ])('is done with a meal when %s during the save, which is nothing the diary would keep', async (_what, change) => {
    const { draft, api } = await setUp();
    api.describe.mockResolvedValue(analysis([food('rice')], { title: '', clarification: { question: 'Fried?', options: ['Yes'] } }));
    await draft.getState().describe('rice');
    const saving = draft.getState().save();
    change(draft);
    await saving;
    expect(isBlank(draft.getState())).toBe(true);
  });

  it('stays with a meal for words that were typed during its save, but not for those it was saved without', async () => {
    const { draft } = await setUp();
    draft.getState().addItem(food('rice'), 'search');
    const saving = draft.getState().save();
    draft.getState().setCorrection('It was fried');
    await saving;
    expect(draft.getState()).toMatchObject({ correction: 'It was fried', draft: { items: [{ id: 'rice' }], mealId: expect.any(String) } });

    await draft.getState().save();
    expect(isBlank(draft.getState())).toBe(true);
    expect(draft.getState().correction).toBe('');
  });

  it('is done with a meal that was saved with a failure on the screen, but stays for one that came during the save', async () => {
    const { draft, api } = await setUp();
    api.describe.mockRejectedValue(new MealApiError('no-food-found', 'No food found'));
    const addTea = async () => {
      draft.getState().addItem(food('rice'), 'search');
      await draft.getState().describe('tea');
      expect(draft.getState().error).toBeDefined();
    };
    await addTea();
    await draft.getState().save();
    expect(isBlank(draft.getState())).toBe(true);

    draft.getState().addItem(food('rice'), 'search');
    const stored = deferred<void>();
    const saving = draft.getState().save(() => stored.promise);
    await draft.getState().describe('tea');
    stored.resolve();
    await saving;
    expect(draft.getState()).toMatchObject({ error: { code: 'no-food-found' }, draft: { items: [{ id: 'rice' }] } });
  });

  it('is done with a meal that only waits for an answer after a save, once that has come and nothing is new', async () => {
    const { draft, api } = await setUp();
    draft.getState().addItem(food('rice'), 'search');
    const answer = deferred<ReturnType<typeof analysis>>();
    api.describe.mockReturnValue(answer.promise);
    const saving = draft.getState().save();
    const describing = draft.getState().describe('tea');
    await saving;
    // The answer still belongs to this meal, so it stays open for it.
    expect(draft.getState()).toMatchObject({ busy: 'analyzing', leaving: undefined, draft: { items: [{ id: 'rice' }] } });
    answer.reject(new MealApiError('no-food-found', 'No food found'));
    await describing;
    expect(hasUnsavedWork(draft.getState())).toBe(false);
  });

  it('keeps a meal that could not be saved, says so, and keeps no copy of its photo', async () => {
    const { draft, api, media, meals } = await setUp();
    api.scan.mockResolvedValue(analysis([food('rice')]));
    await draft.getState().scan(photo);
    jest.spyOn(meals, 'save').mockRejectedValueOnce(new Error('database or disk is full'));
    const onSaved = jest.fn(async () => undefined);
    await expect(draft.getState().save(onSaved)).rejects.toThrow('database or disk is full');
    expect(onSaved).not.toHaveBeenCalled();
    expect(draft.getState()).toMatchObject({ leaving: undefined, saveFailed: true, draft: { items: [{ id: 'rice' }], previewUri: 'file:///cache/preview.jpg' } });
    expect(media.deletePhoto.mock.calls).toEqual([[await media.keepPhoto.mock.results[0]?.value]]);

    const again = draft.getState().save();
    expect(draft.getState().saveFailed).toBe(false);
    expect(await again).toMatchObject({ photo: expect.any(String) });
    expect(media.deletePhoto).toHaveBeenCalledTimes(1);
  });

  it('says nothing about a failed save to a meal that was started since', async () => {
    const { draft, meals } = await setUp();
    jest.spyOn(meals, 'save').mockRejectedValueOnce(new Error('database or disk is full'));
    draft.getState().addItem(food('rice'), 'search');
    const saving = draft.getState().save();
    draft.getState().startNew();
    await expect(saving).rejects.toThrow('database or disk is full');
    expect(draft.getState()).toMatchObject({ saveFailed: false, leaving: undefined });
  });

  it('holds on to a meal until it is deleted, and nothing of it counts as unsaved work', async () => {
    const { draft, meals } = await setUp();
    draft.getState().edit(meal('a'));
    draft.getState().setTitle('Changed');
    expect(hasUnsavedWork(draft.getState())).toBe(true);
    const deleted = deferred<void>();
    const deleting = draft.getState().remove('a', () => deleted.promise);
    expect(draft.getState()).toMatchObject({ leaving: 'deleting', draft: { title: 'Changed' } });
    expect(hasUnsavedWork(draft.getState())).toBe(false);
    // Saving it now would put it back.
    expect(await draft.getState().save()).toBeUndefined();
    expect(await meals.all()).toEqual([]);

    deleted.resolve();
    await deleting;
    expect(draft.getState()).toMatchObject({ leaving: undefined, draft: { day: '2026-12-23', items: [] } });
    expect(draft.getState().draft.mealId).toBeUndefined();
  });

  it('keeps a meal that could not be deleted, for another try', async () => {
    const { draft } = await setUp();
    draft.getState().edit(meal('a'));
    await expect(draft.getState().remove('a', () => Promise.reject(new Error('database is locked')))).rejects.toThrow('database is locked');
    expect(draft.getState()).toMatchObject({ leaving: undefined, draft: { mealId: 'a', title: 'Meal a' } });
  });

  it('is not blank for a saved meal without foods, which can still be deleted, and lets go of it then', async () => {
    const { draft } = await setUp();
    draft.getState().edit(meal('a'));
    draft.getState().removeItem('a-item');
    expect(isBlank(draft.getState())).toBe(false);
    // Leaving it loses nothing: the diary has it as it was.
    expect(hasUnsavedWork(draft.getState())).toBe(false);
    await draft.getState().remove('a', async () => undefined);
    expect(isBlank(draft.getState())).toBe(true);
  });

  it('does not take a meal for the one that is being deleted when that had been left before the question was answered', async () => {
    const { draft, api } = await setUp();
    api.scan.mockResolvedValue(analysis([food('noodles')]));
    draft.getState().edit(meal('a'));
    // A picture that is shared meanwhile starts a meal of its own.
    draft.getState().startNew();
    await draft.getState().scan(photo);
    const deleted = deferred<void>();
    const deleting = draft.getState().remove('a', () => deleted.promise);
    expect(draft.getState().leaving).toBeUndefined();
    deleted.resolve();
    await deleting;
    expect(draft.getState()).toMatchObject({ leaving: undefined, draft: { items: [{ id: 'noodles' }] } });
    expect(hasUnsavedWork(draft.getState())).toBe(true);
  });

  it('knows a meal that is being deleted when it is opened again from a diary that still lists it', async () => {
    const { draft, meals } = await setUp();
    for (const settle of ['reject', 'resolve'] as const) {
      draft.getState().edit(meal('a'));
      const work = deferred<void>();
      const deleting = draft.getState().remove('a', () => work.promise);
      draft.getState().edit(meal('b'));
      expect(draft.getState().leaving).toBeUndefined();
      draft.getState().edit(meal('a'));
      expect(draft.getState().leaving).toBe('deleting');
      // Saving it would put it back.
      expect(await draft.getState().save()).toBeUndefined();
      expect(await meals.all()).toEqual([]);

      work[settle](undefined);
      await deleting.catch(() => undefined);
      expect(draft.getState().leaving).toBeUndefined();
      expect(isBlank(draft.getState())).toBe(settle === 'resolve');
    }
    // It was not deleted, and is not on its way out any more either.
    draft.getState().edit(meal('a'));
    expect(draft.getState().leaving).toBeUndefined();
  });

  it('leaves a meal alone that was started while another one is being deleted, whether that works or not', async () => {
    const { draft } = await setUp();
    for (const settle of ['resolve', 'reject'] as const) {
      draft.getState().edit(meal('a'));
      const work = deferred<void>();
      const deleting = draft.getState().remove('a', () => work.promise);
      draft.getState().startNew();
      draft.getState().addItem(food('tea'), 'manual');
      const saving = draft.getState().save(() => new Promise(() => undefined));
      work[settle](undefined);
      await deleting.catch(() => undefined);
      expect(draft.getState()).toMatchObject({ leaving: 'saving', draft: { items: [{ id: 'tea' }] } });
      void saving;
    }
  });

  it('lets go of a deleted meal also when it was opened a second time meanwhile', async () => {
    const { draft } = await setUp();
    draft.getState().edit(meal('a'));
    const deleted = deferred<void>();
    const deleting = draft.getState().remove('a', () => deleted.promise);
    draft.getState().edit(meal('a'));
    deleted.resolve();
    await deleting;
    expect(isBlank(draft.getState())).toBe(true);
  });

  it('is blank only while there is nothing to show', async () => {
    const { draft, api } = await setUp();
    expect(isBlank(draft.getState())).toBe(true);
    api.describe.mockRejectedValueOnce(new MealApiError('offline', 'No connection'));
    const describing = draft.getState().describe('rice');
    expect(isBlank(draft.getState())).toBe(false);
    await describing;
    expect(isBlank(draft.getState())).toBe(false);
    draft.getState().addItem(food('rice'), 'manual');
    expect(isBlank(draft.getState())).toBe(false);
    draft.getState().removeItem('rice');
    expect(isBlank(draft.getState())).toBe(true);
  });

  it('leaves a meal alone that was started while the one before it is still being saved', async () => {
    const { draft, meals } = await setUp();
    const stored = deferred<void>();
    const save = meals.save.bind(meals);
    jest.spyOn(meals, 'save').mockImplementationOnce(async (entry) => {
      await stored.promise;
      await save(entry);
    });
    draft.getState().addItem(food('rice'), 'manual');
    const saving = draft.getState().save();
    draft.getState().startNew();
    draft.getState().addItem(food('tea'), 'manual');

    stored.resolve();
    expect(await saving).toMatchObject({ items: [{ id: 'rice' }] });
    expect(draft.getState().draft.items).toMatchObject([{ id: 'tea' }]);
    expect(hasUnsavedWork(draft.getState())).toBe(true);
  });

  it('saves the meal even if its photo cannot be stored', async () => {
    const { draft, api, media } = await setUp();
    api.scan.mockResolvedValue(analysis([food('rice')]));
    media.keepPhoto.mockRejectedValue(new Error('disk full'));
    await draft.getState().scan(photo);
    expect(await draft.getState().save()).not.toHaveProperty('photo');
  });

  it('edits a meal in place, and opening it is not a change', async () => {
    const { draft, meals } = await setUp();
    await meals.save(meal('a', { photo: 'a.jpg' }));
    draft.getState().edit(meal('a', { photo: 'a.jpg' }));
    expect(hasUnsavedWork(draft.getState())).toBe(false);
    // Choosing what is chosen already is not a change either.
    draft.getState().setSlot('lunch');
    draft.getState().setDay('2026-12-23');
    expect(hasUnsavedWork(draft.getState())).toBe(false);
    draft.getState().setSlot('dinner');
    expect(hasUnsavedWork(draft.getState())).toBe(true);
    await draft.getState().save();
    expect(await meals.all()).toEqual([meal('a', { photo: 'a.jpg', slot: 'dinner' })]);
  });

  it('repeats a meal as a new one with new item ids', async () => {
    const { draft } = await setUp();
    draft.getState().repeat(meal('a', { photo: 'a.jpg' }), '2026-12-22');
    const { draft: copy } = draft.getState();
    expect(copy).toMatchObject({ day: '2026-12-22', title: 'Meal a' });
    expect(copy).not.toHaveProperty('photo');
    expect(copy.mealId).toBeUndefined();
    expect(copy.items[0]?.id).not.toBe('a-item');
  });

  it('explains an unknown barcode', async () => {
    const { draft, barcodes } = await setUp();
    barcodes.find.mockResolvedValue(undefined);
    await draft.getState().barcode('12345678');
    expect(draft.getState()).toMatchObject({ error: { code: 'not-found' }, canRetry: false });
  });

  it('names an untitled meal after its items', async () => {
    const { draft } = await setUp();
    draft.getState().addItem(food('1', 'Rice'), 'search');
    draft.getState().addItem(food('2', 'Dal'), 'search');
    expect(draftTitle(draft.getState().draft)).toBe('Rice and Dal');
  });
});
