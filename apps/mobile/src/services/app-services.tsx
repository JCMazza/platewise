import type { FoodCatalog } from '@platewise/core';
import { createContext, use, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { MealRepository } from '@/data/meal-repository';
import type { SettingsRepository } from '@/data/settings-repository';
import type { DraftState, DraftStore } from '@/features/draft/draft-store';
import type { MediaService } from './media';

/** Everything screens depend on. Tests provide fakes; `create-app-services.ts` the real ones. */
export interface AppServices {
  meals: MealRepository;
  settings: SettingsRepository;
  /** Takes what was deleted out of the files of the database as well. Every delete ends with it: see `deleting.ts`. */
  eraseDeleted: () => Promise<void>;
  /** Removes the damaged diaries that were kept when a new one was started: see `expo-database.ts`. */
  deleteDamagedDiaries: () => void;
  media: MediaService;
  catalog: FoodCatalog;
  draft: DraftStore;
  exportDiary: () => Promise<void>;
  newId: () => string;
}

const ServicesContext = createContext<AppServices | undefined>(undefined);

export function ServicesProvider({ services, children }: { services: AppServices; children: ReactNode }) {
  return <ServicesContext value={services}>{children}</ServicesContext>;
}

export function useServices(): AppServices {
  const services = use(ServicesContext);
  if (!services) throw new Error('useServices must be used inside ServicesProvider');
  return services;
}

export function useDraft<Selected>(selector: (state: DraftState) => Selected): Selected {
  return useStore(useServices().draft, selector);
}
