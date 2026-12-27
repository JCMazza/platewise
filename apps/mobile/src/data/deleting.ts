import type { AppServices } from '@/services/app-services';

/**
 * Deleting takes two steps. The first one takes something out of the diary. The second one, `eraseDeleted`, takes
 * its words out of the files of the database as well. That step writes the whole database anew: it takes a
 * moment, it needs free room on the phone, and it is cut off when the app is closed meanwhile. So it comes once
 * and last, when everything else is gone already. What it could not do is done at the next start or delete.
 */

export async function deleteMeal(
  { meals, media, eraseDeleted }: Pick<AppServices, 'meals' | 'media' | 'eraseDeleted'>,
  { id, photo }: { id: string; photo?: string },
): Promise<void> {
  await meals.delete(id);
  if (photo) media.deletePhoto(photo);
  await eraseDeleted();
}

export async function deleteEverything({
  meals,
  settings,
  media,
  draft,
  eraseDeleted,
  deleteDamagedDiaries,
}: Pick<AppServices, 'meals' | 'settings' | 'media' | 'draft' | 'eraseDeleted' | 'deleteDamagedDiaries'>): Promise<void> {
  // The pictures come first, and damaged diaries that were kept. On a phone that is full, they make the room the database
  // needs to delete anything.
  media.deleteEverything();
  deleteDamagedDiaries();
  // Then the meal that is not saved yet. An answer that comes for it later is dropped, and cannot bring anything back.
  draft.getState().startNew();
  await meals.deleteAll();
  await settings.reset();
  await eraseDeleted();
}
