import {
  describeItems,
  exactly,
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
}

export interface DraftState {
  draft: Draft;
  /** `analyzing` adds items to the draft; `revising` rewrites the ones it has. */
  busy: 'analyzing' | 'revising' | undefined;
  error: DraftError | undefined;
  canRetry: boolean;
  /** The items before the last correction, so it can be undone. */
  undoItems: FoodItem[] | undefined;
  /** The draft as it was opened. Changes always create a new object, so identity tells them apart. */
  opened: Draft | undefined;

  startNew(day?: Day): void;
  edit(meal: DiaryMeal): void;
  repeat(meal: DiaryMeal, day?: Day): void;
  scan(media: CapturedMedia, note?: string): Promise<void>;
  describe(text: string): Promise<void>;
  barcode(code: string): Promise<void>;
  retry(): Promise<void>;
  revise(instruction: string): Promise<void>;
  undo(): void;
  addItem(item: FoodItem, origin: MealOrigin): void;
  updateItem(item: FoodItem): void;
  removeItem(id: string): void;
  setTitle(title: string): void;
  setSlot(slot: MealSlot): void;
  setDay(day: Day): void;
  dismissClarification(): void;
  save(): Promise<DiaryMeal | undefined>;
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

export function draftTitle(draft: Draft): string {
  return draft.title?.trim() || describeItems(draft.items.map((item) => item.name));
}

/** True when leaving the draft behind would lose something. */
export function hasUnsavedWork({ draft, busy, opened, canRetry }: DraftState): boolean {
  return busy !== undefined || canRetry || (draft.items.length > 0 && draft !== opened);
}

interface Job {
  busy: NonNullable<DraftState['busy']>;
  work: (isCurrent: () => boolean) => Promise<(draft: Draft) => Partial<DraftState>>;
}

/** The same request would get the same answer. */
const POINTLESS_TO_RETRY: ReadonlySet<DraftError['code']> = new Set(['not-found', 'no-food-found', 'declined', 'unreadable-media', 'invalid-request']);

export type DraftStore = ReturnType<typeof createDraftStore>;

export function createDraftStore({ api, barcodes, media, meals, newId, now }: DraftDependencies) {
  const emptyDraft = (day?: Day): Draft => ({
    day: day ?? toDay(now()),
    slot: slotForHour(now().getHours()),
    origin: 'manual',
    items: [],
    demo: false,
  });

  return createStore<DraftState>()((set, get) => {
    /** Counts drafts. An answer that belongs to an earlier one is dropped. */
    let generation = 0;
    /** Analyses of one draft run one after another, so each adds to what the previous one found. */
    let queue = Promise.resolve();
    let waiting = 0;
    let failed: Job[] = [];
    let isSaving = false;

    const reset = (draft: Draft, opened?: Draft) => {
      generation += 1;
      queue = Promise.resolve();
      waiting = 0;
      failed = [];
      set({ draft, busy: undefined, error: undefined, canRetry: false, undoItems: undefined, opened });
    };

    const execute = async (job: Job, ownGeneration: number) => {
      const isCurrent = () => generation === ownGeneration;
      if (!isCurrent()) return;
      set({ busy: job.busy });
      try {
        const apply = await job.work(isCurrent);
        if (isCurrent()) set(apply(get().draft));
      } catch (cause) {
        if (!isCurrent()) return;
        const error = toDraftError(cause);
        if (!POINTLESS_TO_RETRY.has(error.code)) failed.push(job);
        set({ error, canRetry: failed.length > 0 });
      }
      if (!isCurrent()) return;
      waiting -= 1;
      if (waiting === 0) set({ busy: undefined });
    };

    const enqueue = (job: Job): Promise<void> => {
      if (waiting === 0) {
        // Whatever failed before is replaced by this new attempt.
        failed = [];
        set({ busy: job.busy, error: undefined, canRetry: false });
      }
      waiting += 1;
      const ownGeneration = generation;
      queue = queue.then(() => execute(job, ownGeneration));
      return queue;
    };

    const enqueueWork = (busy: Job['busy'], work: Job['work']) => enqueue({ busy, work });

    const addAnalysis = (draft: Draft, result: MealDraft, origin: MealOrigin): Partial<DraftState> => {
      const isFirst = draft.items.length === 0;
      return {
        draft: {
          ...draft,
          items: [...draft.items, ...result.items],
          demo: draft.demo || result.demo,
          clarification: result.clarification,
          ...(isFirst && !draft.mealId ? { origin, title: draft.title ?? result.title } : {}),
        },
        undoItems: undefined,
      };
    };

    const updateDraft = (change: (draft: Draft) => Partial<Draft>) => {
      set(({ draft }) => ({ draft: { ...draft, ...change(draft) } }));
    };

    return {
      draft: emptyDraft(),
      busy: undefined,
      error: undefined,
      canRetry: false,
      undoItems: undefined,
      opened: undefined,

      startNew: (day) => reset(emptyDraft(day)),
      edit: ({ id, ...meal }) => {
        const draft = { ...meal, mealId: id, demo: false };
        reset(draft, draft);
      },
      repeat: (meal, day) =>
        reset({
          ...emptyDraft(day),
          title: meal.title,
          origin: meal.origin,
          items: meal.items.map((item) => ({ ...item, id: newId() })),
        }),

      scan: (captured, note) =>
        enqueueWork('analyzing', async (isCurrent) => {
          const prepared = await media.prepare(captured).catch(() => {
            throw new UnreadableMediaError();
          });
          // Show the picture while waiting, and keep it if the analysis fails.
          if (isCurrent()) updateDraft((draft) => (draft.photo || draft.previewUri ? {} : { previewUri: prepared.previewUri }));
          const result = await api.scan({ kind: captured.kind, images: prepared.images, ...(note ? { note } : {}) });
          return (draft) => addAnalysis(draft, result, captured.kind);
        }),

      describe: (text) =>
        enqueueWork('analyzing', async () => {
          const result = await api.describe(text);
          return (draft) => addAnalysis(draft, result, 'text');
        }),

      barcode: (code) =>
        enqueueWork('analyzing', async () => {
          const item = await barcodes.find(code);
          if (!item) throw new MealApiError('not-found', 'This product is not in the database. A photo of its label works too.');
          return (draft) => ({
            draft: { ...draft, items: [...draft.items, item], ...(draft.items.length === 0 && !draft.mealId ? { origin: 'barcode' as const } : {}) },
          });
        }),

      retry: async () => {
        const jobs = failed;
        await Promise.all(jobs.map(enqueue));
      },

      revise: (instruction) =>
        enqueueWork('revising', async () => {
          const before = get().draft.items;
          const result = await api.revise(before, instruction);
          // The answer replaces the whole list, so it must not wipe out something added meanwhile.
          if (get().draft.items !== before) throw new MealApiError('busy', 'The meal changed in the meantime. Please try again.');
          return (draft) => ({
            draft: { ...draft, items: result.items, clarification: undefined },
            undoItems: before,
          });
        }),

      undo: () => {
        const { undoItems } = get();
        if (!undoItems) return;
        updateDraft(() => ({ items: undoItems }));
        set({ undoItems: undefined });
      },

      addItem: (item, origin) => {
        updateDraft((draft) => ({
          items: [...draft.items, item],
          ...(draft.items.length === 0 && !draft.mealId ? { origin } : {}),
        }));
        failed = [];
        set({ error: undefined, canRetry: false, undoItems: undefined });
      },
      updateItem: (item) => {
        updateDraft((draft) => ({ items: draft.items.map((current) => (current.id === item.id ? item : current)) }));
        set({ undoItems: undefined });
      },
      removeItem: (id) => {
        updateDraft((draft) => ({ items: draft.items.filter((item) => item.id !== id) }));
        set({ undoItems: undefined });
      },
      setTitle: (title) => updateDraft(() => ({ title })),
      setSlot: (slot) => updateDraft(() => ({ slot })),
      setDay: (day) => updateDraft(() => ({ day })),
      dismissClarification: () => updateDraft(() => ({ clarification: undefined })),

      save: async () => {
        const { draft, busy } = get();
        if (busy || isSaving || draft.items.length === 0) return undefined;
        isSaving = true;
        try {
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
          await meals.save(meal);
          reset(emptyDraft());
          return meal;
        } finally {
          isSaving = false;
        }
      },
    };
  });
}

class UnreadableMediaError extends Error {}

function toDraftError(error: unknown): DraftError {
  if (error instanceof MealApiError) return { code: error.code, message: error.message };
  if (error instanceof UnreadableMediaError) {
    return { code: 'unreadable-media', message: 'This picture or video could not be read. Try another one.' };
  }
  return { code: 'internal', message: 'Something went wrong. Please try again.' };
}

/** Builds an item from values the user typed for one portion, whose weight they may not know. */
export function customItem(id: string, name: string, portion: Nutrients, grams?: number): FoodItem {
  const item = { id, name, source: { kind: 'custom' }, confidence: 'high' } as const;
  return grams
    ? { ...item, grams: exactly(grams), per100g: per100gFrom(portion, grams), portions: [{ label: '1 portion', grams }] }
    : { ...item, grams: exactly(100), per100g: portion, portions: [], weightUnknown: true };
}
