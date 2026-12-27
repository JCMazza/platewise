import {
  describeItems,
  exactly,
  hourOf,
  MAX_REVISED_ITEMS,
  per100gFrom,
  slotForHour,
  toDay,
  type Clarification,
  type Day,
  type FoodItem,
  type MealDraft,
  type MealOrigin,
  type MealSlot,
  type Nutrients,
} from '@platewise/core';
import { createStore } from 'zustand/vanilla';
import type { DiaryMeal, MealRepository } from '@/data/meal-repository';
import { MealApiError, type MealApi, type MealApiErrorCode } from '@/services/meal-api';
import type { BarcodeLookup } from '@/services/open-food-facts';
import type { CapturedMedia, MediaService } from '@/services/media';

/**
 * The meal being put together. Every way of logging (photo, screenshot, video, text, barcode,
 * search, manual) ends here, and nothing reaches the diary until `save`.
 */
export interface Draft {
  /** Set when an existing meal is being edited. */
  mealId?: string;
  createdAt?: string;
  /** Undefined until the user or an analysis names the meal; the items describe it meanwhile. */
  title?: string;
  /** The name comes from an analysis, and not from the user. It goes with the foods it was made for. */
  isTitleProposed?: boolean;
  /** The name came with the foods of an earlier meal. It may be the user's own, so no correction changes it, but it goes with the last food. */
  isTitleRepeated?: boolean;
  day: Day;
  slot: MealSlot;
  origin: MealOrigin;
  items: FoodItem[];
  clarification?: Clarification;
  demo: boolean;
  previewUri?: string;
  photo?: string;
}

export interface DraftError {
  code: MealApiErrorCode | 'unreadable-media';
  message: string;
  /** What did not work: a correction, or adding foods to the meal. */
  during: Job['busy'];
}

/** A question to the outside that has no answer yet, in words that can be stored: enough to ask again in an app that was opened anew. */
export type OpenRequest = { kind: 'media'; media: CapturedMedia; note?: string } | { kind: 'text'; text: string } | { kind: 'barcode'; code: string };

/** All of an unsaved meal that is worth keeping when the phone closes the app. */
export type KeptMeal = Pick<DraftState, 'draft' | 'correction' | 'openRequests'> & { opened?: Draft };

/** What an answer did to a meal that had foods already. */
export interface Answer {
  /** How many foods it added. A correction has none: it rewrites the list. */
  added?: number;
  /** What undoing it brings back: the foods, the question and the mark of a sample, and no picture where that came with it. */
  before: Partial<Draft>;
}

export interface DraftState {
  draft: Draft;
  /** Counts the meals. An answer for an earlier one is dropped, and a meal that is gone is told from one without foods. */
  generation: number;
  /** `analyzing` adds items to the draft; `revising` rewrites the ones it has. */
  busy: 'analyzing' | 'revising' | undefined;
  /** The picture of the meal is being made ready. Its place can be kept free, so that nothing moves once it is there. */
  awaitsPicture: boolean;
  /** The meal is on its way into the diary or out of it. The store holds on to it until it is there. */
  leaving: 'saving' | 'deleting' | undefined;
  /** The last try to save the meal did not work. */
  saveFailed: boolean;
  error: DraftError | undefined;
  canRetry: boolean;
  /** The foods that are still being looked for, and those that could not be looked for so far. */
  openRequests: readonly OpenRequest[];
  /** The last thing that can be undone. Any later change to the foods ends that: undoing would take the change away without a word. */
  lastAnswer: Answer | undefined;
  /** A correction in words, as far as it is typed. The meal is still without it, so nobody may be left to believe otherwise. */
  correction: string;
  /** The meal as the diary has it, if it is there. */
  opened: Draft | undefined;
  /** What was just written to the diary, and the draft it was made from. The store holds on to the meal until the diary was read anew. */
  written: { meal: DiaryMeal; draft: Draft } | undefined;

  startNew(day?: Day): void;
  edit(meal: DiaryMeal): void;
  repeat(meal: DiaryMeal, day?: Day): void;
  scan(media: CapturedMedia, note?: string): Promise<void>;
  /** For a picture or video that the phone could not hand over. It ends like one that the app cannot read. */
  scanUnreadable(): Promise<void>;
  describe(text: string): Promise<void>;
  barcode(code: string): Promise<void>;
  retry(): Promise<void>;
  setCorrection(text: string): void;
  revise(instruction: string): Promise<void>;
  undo(): void;
  /** Whoever adds a food by hand has given up on what could not be sent, unless `keepsRetry` says that this has nothing to do with it. */
  addItem(item: FoodItem, origin: MealOrigin, options?: { keepsRetry?: boolean }): void;
  updateItem(item: FoodItem): void;
  removeItem(id: string): void;
  /** Whoever types a name has made it their own. `isRepeated` is for one that comes with the foods of an earlier meal. */
  setTitle(title: string, options?: { isRepeated?: boolean }): void;
  setSlot(slot: MealSlot): void;
  setDay(day: Day): void;
  dismissClarification(): void;
  /** Puts the meal into the diary. The store lets go of it once `onSaved` is done, for example with reading the diary anew. */
  save(onSaved?: (meal: DiaryMeal) => Promise<void>): Promise<DiaryMeal | undefined>;
  /** For a meal of the diary: the store lets go of it once `work` has deleted it. If that fails, the meal stays open for another try. */
  remove(mealId: string, work: () => Promise<void>): Promise<void>;
}

export interface DraftDependencies {
  api: MealApi;
  barcodes: BarcodeLookup;
  media: MediaService;
  meals: MealRepository;
  newId: () => string;
  now: () => Date;
}

export const MAX_TITLE_LENGTH = 200;
/** The name of a meal is one line, also when it was pasted from a text of several. */
const onOneLine = (title: string) => title.replace(/\s*[\n\r\u2028\u2029]\s*/g, ' ');

export function draftTitle(draft: Pick<Draft, 'title' | 'items'>): string {
  return draft.title?.trim() || describeItems(draft.items.map((item) => item.name));
}

/** True when leaving the draft behind would lose something. Nothing of a meal that is being deleted is a loss. */
export function hasUnsavedWork({ draft, busy, leaving, opened, canRetry, correction }: DraftState): boolean {
  if (leaving === 'deleting') return false;
  return busy !== undefined || canRetry || (draft.items.length > 0 && (!opened || !isSameInDiary(draft, opened) || correction.trim() !== ''));
}

/** True when the diary would keep the same of both. A question that was skipped, for example, makes no difference there. */
function isSameInDiary(one: Draft, other: Draft): boolean {
  return (
    one.day === other.day &&
    one.slot === other.slot &&
    draftTitle(one) === draftTitle(other) &&
    one.previewUri === other.previewUri &&
    one.items.length === other.items.length &&
    one.items.every((item, index) => item === other.items[index])
  );
}

/** A draft whose meal the diary has by now: under the id, and with the picture, that it has there. */
function asInDiary({ id, createdAt, photo }: DiaryMeal, draft: Draft): Draft {
  return { ...draft, mealId: id, createdAt, ...(photo ? { photo, previewUri: undefined } : {}) };
}

/** What would be lost if the phone closed the app now. Of a meal that the diary has already, that is at most a change made since then. */
export function toKeep(state: DraftState): KeptMeal | undefined {
  const { written } = state;
  const draft = written ? asInDiary(written.meal, state.draft) : state.draft;
  const opened = written ? asInDiary(written.meal, written.draft) : state.opened;
  if (!hasUnsavedWork({ ...state, draft, opened })) return undefined;
  return { draft, ...(opened ? { opened } : {}), correction: state.correction, openRequests: state.openRequests };
}

/**
 * True while there is nothing to show of a meal: no food, no wait for one, and no word on why there is none. A meal of the
 * diary is still that meal without its foods: it can be deleted.
 */
export function isBlank({ draft, busy, error }: DraftState): boolean {
  return !draft.mealId && draft.items.length === 0 && !busy && !error;
}

/**
 * A meal with nothing in it is for the day and the time of the first food that is logged. It may have been started long before, by
 * somebody who was interrupted, and then starts anew.
 */
export function renewBlank(store: DraftStore): void {
  if (isBlank(store.getState())) store.getState().startNew();
}

interface Job {
  busy: NonNullable<DraftState['busy']>;
  work: (isCurrent: () => boolean) => Promise<(draft: Draft) => Partial<DraftState>>;
  /** Not for a correction: its words stay in the field until they have done their work. */
  request?: OpenRequest;
}

interface Failure {
  job: Job;
  error: DraftError;
}

/** The same request would get the same answer. */
const POINTLESS_TO_RETRY: ReadonlySet<DraftError['code']> = new Set(['not-found', 'no-food-found', 'declined', 'unreadable-media', 'invalid-request']);

/** What an answer replaces. One that holds sample data sets the mark of a sample as well. */
const answered = ({ items, clarification, demo }: Draft): Answer['before'] => ({ items, clarification, demo });

/** The restart itself is no failure of the picture or the text, but only the user can decide to send it once more. */
const CLOSED_MEANWHILE: DraftError = { code: 'internal', message: 'The app was closed before the answer came.', during: 'analyzing' };

/**
 * The name of a meal of the diary, if it is more than a list of its foods. Such a list is what the app calls a meal that nobody has
 * named. It is left out, so that it follows the foods when they change.
 */
export function ownTitle({ title, items }: Pick<DiaryMeal, 'title' | 'items'>): string | undefined {
  return title === draftTitle({ items }).slice(0, MAX_TITLE_LENGTH) ? undefined : title;
}

export type DraftStore = ReturnType<typeof createDraftStore>;

/** `kept` is a meal that was not saved when the app was closed. The store goes on with it. */
export function createDraftStore({ api, barcodes, media, meals, newId, now }: DraftDependencies, kept?: KeptMeal) {
  const emptyDraft = (day?: Day): Draft => ({
    day: day ?? toDay(now()),
    slot: slotForHour(hourOf(now())),
    origin: 'manual',
    items: [],
    demo: false,
  });

  return createStore<DraftState>()((set, get) => {
    /** Analyses of one draft run one after another, so each adds to what the previous one found. */
    let queue = Promise.resolve();
    let waiting: Job[] = [];
    let failed: Failure[] = [];
    /** What the answers of this wait have added so far. They are told as one, and undone as one. */
    let arrived: Answer | undefined;
    /** The picture of the meal, for as long as no food has come of it. */
    let unanswered: string | undefined;
    /** The meals that are on their way out of the diary. It lists them until that is done, so one of them can be opened again. */
    const deleting = new Set<string>();

    /** The part of the state that tells how the work on the meal stands. */
    const progress = () => ({
      busy: waiting[0]?.busy,
      canRetry: failed.length > 0,
      openRequests: [...failed.map(({ job }) => job), ...waiting].flatMap(({ request }) => request ?? []),
    });

    const reset = (draft: Draft, { opened, leaving }: Partial<Pick<DraftState, 'opened' | 'leaving'>> = {}) => {
      queue = Promise.resolve();
      waiting = [];
      failed = [];
      unanswered = undefined;
      set({
        ...progress(),
        draft,
        generation: get().generation + 1,
        awaitsPicture: false,
        leaving,
        saveFailed: false,
        error: undefined,
        lastAnswer: undefined,
        correction: '',
        opened,
        written: undefined,
      });
    };

    const execute = async (job: Job, ownGeneration: number) => {
      const isCurrent = () => get().generation === ownGeneration;
      if (!isCurrent()) return;
      set(progress());
      let outcome: Partial<DraftState>;
      try {
        const apply = await job.work(isCurrent);
        if (!isCurrent()) return;
        outcome = apply(get().draft);
      } catch (cause) {
        if (!isCurrent()) return;
        const error = toDraftError(cause, job.busy);
        if (!POINTLESS_TO_RETRY.has(error.code)) failed.push({ job, error });
        outcome = { error };
      }
      waiting = waiting.filter((other) => other !== job);
      // The foods come together with the end of the wait. What is kept of the meal never has them twice, or not at all.
      set({ ...outcome, ...progress() });
    };

    /** Whatever failed before is replaced by this new attempt, except for what is `stillOpen`: that goes on waiting for another try. */
    const enqueue = (job: Job, stillOpen: Failure[] = []): Promise<void> => {
      let { error } = get();
      if (waiting.length === 0) {
        failed = stillOpen;
        error = failed.at(-1)?.error;
        arrived = undefined;
      }
      waiting.push(job);
      set({ error, ...progress() });
      const { generation } = get();
      queue = queue.then(() => execute(job, generation));
      return queue;
    };

    const addAnalysis = (draft: Draft, result: MealDraft, origin: MealOrigin, before = answered(draft)): Partial<DraftState> => {
      const isFirst = draft.items.length === 0;
      // Not together with an earlier one if something was changed in between: undoing would take the change away without a word.
      const earlier = arrived && arrived === get().lastAnswer ? arrived : undefined;
      arrived = isFirst ? undefined : { added: (earlier?.added ?? 0) + result.items.length, before: { ...before, ...earlier?.before } };
      return {
        draft: {
          ...draft,
          items: [...draft.items, ...result.items],
          demo: draft.demo || result.demo,
          clarification: result.clarification,
          ...(isFirst && !draft.mealId ? { origin } : {}),
          ...(isFirst && !draft.mealId && draft.title === undefined ? { title: onOneLine(result.title), isTitleProposed: true } : {}),
        },
        // In a meal that has foods already the new ones are easy to miss, most of all when they come from a picture that was shared.
        lastAnswer: arrived,
      };
    };

    const updateDraft = (change: (draft: Draft) => Partial<Draft>) => set(({ draft }) => ({ draft: { ...draft, ...change(draft) } }));

    const scanWork =
      (captured: CapturedMedia, note?: string): Job['work'] =>
      async (isCurrent) => {
        // The first picture stands for the meal. It shows while the answer is on its way, and stays if that fails: its foods
        // can be added by hand. Another picture then takes its place, or the meal would keep a picture of something else. So
        // does one for a meal whose foods were all taken out.
        const { photo, previewUri, items } = get().draft;
        const isFirst = items.length === 0 || (!photo && (!previewUri || previewUri === unanswered));
        set({ awaitsPicture: isFirst });
        const prepared = await media.prepare(captured).catch(() => undefined);
        // Whoever has discarded the meal meanwhile does not want the picture to go anywhere.
        if (!isCurrent()) return () => ({});
        if (prepared && isFirst) {
          unanswered = prepared.previewUri;
          updateDraft(() => ({ previewUri: prepared.previewUri }));
        }
        set({ awaitsPicture: false });
        if (!prepared) throw new UnreadableMediaError();
        const result = await api.scan({ kind: captured.kind, images: prepared.images, ...(note ? { note } : {}) });
        return (draft) => {
          if (isFirst) unanswered = undefined;
          return addAnalysis(draft, result, captured.kind, { ...answered(draft), ...(isFirst ? { previewUri: undefined } : {}) });
        };
      };

    /** The request says all there is to know about the work, so an app that was opened anew can take it up again. */
    const toJob = (request: OpenRequest): Job => {
      switch (request.kind) {
        case 'media':
          return { busy: 'analyzing', request, work: scanWork(request.media, request.note) };
        case 'text':
          return {
            busy: 'analyzing',
            request,
            work: async () => {
              const result = await api.describe(request.text);
              return (draft) => addAnalysis(draft, result, 'text');
            },
          };
        case 'barcode':
          return {
            busy: 'analyzing',
            request,
            work: async () => {
              const item = await barcodes.find(request.code);
              if (!item) throw new MealApiError('not-found', 'This product is not in the database. A photo of its label works too.');
              return (draft) => ({
                draft: { ...draft, items: [...draft.items, item], ...(draft.items.length === 0 && !draft.mealId ? { origin: 'barcode' as const } : {}) },
                lastAnswer: undefined,
              });
            },
          };
      }
    };
    failed = (kept?.openRequests ?? []).map((request) => ({ job: toJob(request), error: CLOSED_MEANWHILE }));

    const writeToDiary = async (draft: Draft): Promise<DiaryMeal> => {
      const id = draft.mealId ?? newId();
      // A photo that cannot be stored must not cost the user the meal.
      const kept = draft.previewUri ? await media.keepPhoto(id, draft.previewUri).catch(() => undefined) : undefined;
      const photo = kept ?? draft.photo;
      const meal: DiaryMeal = {
        id,
        day: draft.day,
        slot: draft.slot,
        title: draftTitle(draft).slice(0, MAX_TITLE_LENGTH),
        origin: draft.origin,
        items: draft.items,
        createdAt: draft.createdAt ?? now().toISOString(),
        ...(photo ? { photo } : {}),
      };
      try {
        await meals.save(meal);
      } catch (error) {
        // Without its meal nothing would ever delete it.
        if (kept) media.deletePhoto(kept);
        throw error;
      }
      return meal;
    };

    return {
      draft: kept?.draft ?? emptyDraft(),
      opened: kept?.opened,
      written: undefined,
      correction: kept?.correction ?? '',
      error: failed.at(-1)?.error,
      ...progress(),
      generation: 0,
      awaitsPicture: false,
      leaving: undefined,
      saveFailed: false,
      lastAnswer: undefined,

      startNew: (day) => reset(emptyDraft(day)),
      edit: ({ id, ...meal }) => {
        const draft = { ...meal, title: ownTitle(meal), mealId: id, demo: false };
        reset(draft, { opened: draft, leaving: deleting.has(id) ? 'deleting' : undefined });
      },
      repeat: (meal, day) => {
        const title = ownTitle(meal);
        reset({
          ...emptyDraft(day),
          ...(title ? { title, isTitleRepeated: true } : {}),
          origin: meal.origin,
          items: meal.items.map((item) => ({ ...item, id: newId() })),
        });
      },

      scan: (captured, note) => enqueue(toJob({ kind: 'media', media: captured, ...(note ? { note } : {}) })),
      scanUnreadable: () => {
        const work = async () => {
          throw new UnreadableMediaError();
        };
        // Nothing new was sent, so what could not be sent before still waits for another try.
        return enqueue({ busy: 'analyzing', work }, failed);
      },
      describe: (text) => enqueue(toJob({ kind: 'text', text })),
      barcode: (code) => enqueue(toJob({ kind: 'barcode', code })),

      retry: async () => {
        const jobs = failed.map(({ job }) => job);
        // One press is one try, also while another picture is still being analyzed.
        failed = [];
        set({ error: undefined });
        await Promise.all(jobs.map((job) => enqueue(job)));
      },

      setCorrection: (text) => set({ correction: text }),
      revise: (instruction) => {
        const work: Job['work'] = async () => {
          const { items } = get().draft;
          if (items.length > MAX_REVISED_ITEMS) {
            throw new MealApiError('invalid-request', `A correction in words works for up to ${MAX_REVISED_ITEMS} foods. You can still change each food by hand.`);
          }
          const result = await api.revise(items, instruction);
          // The answer replaces the whole list, so it must not wipe out something added meanwhile.
          if (get().draft.items !== items) throw new MealApiError('busy', 'The meal changed in the meantime. Please try again.');
          return (draft) => {
            // A name that was made for the foods of before is replaced along with them, and one that was typed is not. A server
            // that has no new name lists the foods instead. As long as they are the same foods, that says less than the name.
            const listed = describeItems(result.items.map(({ name }) => name));
            const hasNewName = result.title !== listed || describeItems(items.map(({ name }) => name)) !== listed;
            const renamed = draft.isTitleProposed && result.title && hasNewName ? { title: onOneLine(result.title) } : {};
            // One that came with the foods of an earlier meal goes if no food is left, as it does when they are taken out by hand.
            const unnamed = draft.isTitleRepeated && result.items.length === 0 ? { title: undefined, isTitleRepeated: undefined } : {};
            return {
              // A server without an AI key answers a correction with sample data too, and says so.
              draft: { ...draft, ...renamed, ...unnamed, items: result.items, demo: draft.demo || result.demo, clarification: undefined },
              lastAnswer: { before: { ...answered(draft), title: draft.title, isTitleRepeated: draft.isTitleRepeated } },
              // The words stay until they have done their work, so nothing has to be typed twice after a failure. What was typed
              // since they were sent has not been sent.
              ...(get().correction.trim() === instruction ? { correction: '' } : {}),
            };
          };
        };
        // A correction is about the foods that are there. A picture that could not be sent goes on waiting for another try.
        return enqueue({ busy: 'revising', work }, failed.filter(({ job }) => job.busy === 'analyzing'));
      },

      undo: () => {
        const { lastAnswer } = get();
        if (!lastAnswer) return;
        // A name that was typed since then stays. If there is none, the one that went with the foods comes back with them.
        updateDraft(({ title, isTitleProposed, isTitleRepeated }) => ({
          ...lastAnswer.before,
          ...(title === undefined || isTitleProposed ? {} : { title, isTitleRepeated }),
        }));
        set({ lastAnswer: undefined });
      },

      addItem: (item, origin, { keepsRetry = false } = {}) => {
        updateDraft((draft) => ({
          items: [...draft.items, item],
          ...(draft.items.length === 0 && !draft.mealId ? { origin } : {}),
        }));
        if (!keepsRetry) failed = [];
        set({ lastAnswer: undefined, ...(keepsRetry ? {} : { error: undefined }), ...progress() });
      },
      updateItem: (item) => {
        updateDraft((draft) => ({ items: draft.items.map((current) => (current.id === item.id ? item : current)) }));
        set({ lastAnswer: undefined });
      },
      removeItem: (id) => {
        updateDraft((draft) => {
          const items = draft.items.filter((item) => item.id !== id);
          // Whatever is added next is another dish, and gets a name of its own.
          const isNameGone = items.length === 0 && (draft.isTitleProposed || draft.isTitleRepeated);
          return { items, ...(isNameGone ? { title: undefined, isTitleProposed: undefined, isTitleRepeated: undefined } : {}) };
        });
        set({ lastAnswer: undefined });
      },
      setTitle: (title, { isRepeated } = {}) => updateDraft(() => ({ title: onOneLine(title), isTitleProposed: undefined, isTitleRepeated: isRepeated })),
      setSlot: (slot) => updateDraft(() => ({ slot })),
      setDay: (day) => updateDraft(() => ({ day })),
      dismissClarification: () => updateDraft(() => ({ clarification: undefined })),

      save: async (onSaved) => {
        const { draft, busy, leaving } = get();
        if (busy || leaving || draft.items.length === 0) return undefined;
        set({ leaving: 'saving', saveFailed: false });
        const atPress = get();
        const isCurrent = () => get().generation === atPress.generation;
        let meal: DiaryMeal;
        try {
          meal = await writeToDiary(draft);
        } catch (error) {
          if (isCurrent()) set({ leaving: undefined, saveFailed: true });
          throw error;
        }
        if (isCurrent()) set({ written: { meal, draft } });
        await onSaved?.(meal);
        // Another meal was started in the meantime. That one is still being put together.
        if (!isCurrent()) return meal;
        const latest = get();
        const isDone = !latest.busy && latest.error === atPress.error && latest.correction === atPress.correction && isSameInDiary(latest.draft, draft);
        if (isDone) {
          // Whoever has gone back to add something else is still busy with the same day.
          reset(emptyDraft(draft.day));
        } else {
          // Something was changed or added since the press. The diary does not have that yet, so it goes on as a change of the meal it has.
          set({ draft: asInDiary(meal, latest.draft), opened: asInDiary(meal, draft), written: undefined, leaving: undefined });
        }
        return meal;
      },

      remove: async (mealId, work) => {
        // By then the store may hold another meal, one from a picture that was just shared for example. That one stays as it is.
        const isOpen = () => get().draft.mealId === mealId;
        deleting.add(mealId);
        if (isOpen()) set({ leaving: 'deleting' });
        try {
          await work();
        } catch (error) {
          if (isOpen()) set({ leaving: undefined });
          throw error;
        } finally {
          deleting.delete(mealId);
        }
        if (isOpen()) reset(emptyDraft());
      },
    };
  });
}

class UnreadableMediaError extends Error {}

function toDraftError(error: unknown, during: DraftError['during']): DraftError {
  if (error instanceof MealApiError) return { code: error.code, message: error.message, during };
  if (error instanceof UnreadableMediaError) {
    return { code: 'unreadable-media', message: 'This picture or video could not be read. Try another one.', during };
  }
  return { code: 'internal', message: 'Something went wrong. Please try again.', during };
}

/** Builds an item from values the user typed for one portion, whose weight they may not know. */
export function customItem(id: string, name: string, portion: Nutrients, grams?: number): FoodItem {
  const item = { id, name, source: { kind: 'custom' }, confidence: 'high' } as const;
  return grams
    ? { ...item, grams: exactly(grams), per100g: per100gFrom(portion, grams), portions: [{ label: '1 portion', grams }] }
    : { ...item, grams: exactly(100), per100g: portion, portions: [], weightUnknown: true };
}
