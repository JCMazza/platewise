import { draftTitle, hasUnsavedWork } from '@/features/draft/draft-store';
import { MealApiError } from '@/services/meal-api';
import { analysis, food, meal, testServices } from './support/fakes';

const NOW = new Date(2026, 11, 23, 12, 30);
const setUp = () => testServices({ now: () => NOW });
const photo = { kind: 'photo', uri: 'file:///camera.jpg' } as const;

function deferred<Value>() {
  let resolve!: (value: Value) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<Value>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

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
    expect(draft.getState().undoItems).toBeUndefined();
  });

  it('cannot undo past a later change', async () => {
    const { draft, api } = await setUp();
    draft.getState().addItem(food('chicken'), 'manual');
    api.revise.mockResolvedValue(analysis([food('turkey')]));
    await draft.getState().revise('it was turkey');
    draft.getState().addItem(food('oil'), 'manual');
    draft.getState().undo();
    expect(draft.getState().draft.items).toMatchObject([{ id: 'turkey' }, { id: 'oil' }]);
  });

  it('saves once when the button is pressed twice', async () => {
    const { draft, meals } = await setUp();
    draft.getState().addItem(food('rice'), 'search');
    await Promise.all([draft.getState().save(), draft.getState().save()]);
    expect(await meals.all()).toHaveLength(1);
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
