import type { ScanImage, ScanKind } from '@platewise/core';

export interface CapturedMedia {
  kind: ScanKind;
  uri: string;
}

export interface PreparedMedia {
  /** What is sent for analysis. Re-encoding drops all metadata, including location. */
  images: ScanImage[];
  /** Local JPEG to show, and to keep with the meal if it is saved. */
  previewUri: string;
}

export interface MediaService {
  prepare(media: CapturedMedia): Promise<PreparedMedia>;
  /** Moves a preview out of the cache. Returns the stored file name. */
  keepPhoto(mealId: string, previewUri: string): Promise<string>;
  photoUri(name: string): string;
  deletePhoto(name: string): void;
  /** Removes the photos and every temporary copy of pictures, videos and exports. */
  deleteEverything(): void;
}
