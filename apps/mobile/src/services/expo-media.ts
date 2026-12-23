import type { ScanImage } from '@platewise/core';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { clearSharedPayloads } from 'expo-sharing';
import { createVideoPlayer, type VideoPlayer } from 'expo-video';
import type { CapturedMedia, MediaService, PreparedMedia } from './media';

type ManipulatorSource = Parameters<typeof ImageManipulator.manipulate>[0];

const MAX_EDGE = 1280;
const JPEG_QUALITY = 0.75;
const VIDEO_FRAMES = 3;
const VIDEO_LOAD_TIMEOUT_MS = 10_000;

export class ExpoMediaService implements MediaService {
  private readonly photos = new Directory(Paths.document, 'meal-photos');

  async prepare({ kind, uri }: CapturedMedia): Promise<PreparedMedia> {
    const encoded = kind === 'video' ? await encodeFrames(uri) : [await encode(uri)];
    const [first] = encoded;
    if (!first) throw new Error('No frame could be read from the video');
    return { images: encoded.map(({ image }) => image), previewUri: first.uri };
  }

  async keepPhoto(mealId: string, previewUri: string): Promise<string> {
    if (!this.photos.exists) this.photos.create({ intermediates: true });
    const name = `${mealId}.jpg`;
    const target = new File(this.photos, name);
    if (target.exists) target.delete();
    await new File(previewUri).copy(target);
    return name;
  }

  photoUri(name: string): string {
    return new File(this.photos, name).uri;
  }

  deletePhoto(name: string): void {
    const file = new File(this.photos, name);
    if (file.exists) file.delete();
  }

  deleteEverything(): void {
    if (this.photos.exists) this.photos.delete();
    // The camera, the picker, the image encoder and the CSV export all leave files in the cache.
    for (const entry of new Directory(Paths.cache).list()) {
      try {
        entry.delete();
      } catch (error) {
        console.warn('A temporary file could not be deleted', error);
      }
    }
    clearSharedPayloads();
  }
}

async function encode(source: ManipulatorSource): Promise<{ image: ScanImage; uri: string }> {
  const original = await ImageManipulator.manipulate(source).renderAsync();
  const isLandscape = original.width >= original.height;
  const isLarge = Math.max(original.width, original.height) > MAX_EDGE;
  const rendered = isLarge
    ? await ImageManipulator.manipulate(original)
        .resize(isLandscape ? { width: MAX_EDGE } : { height: MAX_EDGE })
        .renderAsync()
    : original;
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY, base64: true });
  if (!saved.base64) throw new Error('The image could not be encoded');
  return { image: { mediaType: 'image/jpeg', data: saved.base64 }, uri: saved.uri };
}

/** A few stills carry what matters and keep the upload and its cost close to that of a photo. */
async function encodeFrames(uri: string) {
  const player = createVideoPlayer({ uri });
  try {
    const duration = await loadDuration(player);
    const times = Array.from({ length: VIDEO_FRAMES }, (_, index) => ((index + 0.5) / VIDEO_FRAMES) * duration);
    const thumbnails = await player.generateThumbnailsAsync(times, { maxWidth: MAX_EDGE, maxHeight: MAX_EDGE });
    const frames = [];
    for (const thumbnail of thumbnails) frames.push(await encode(thumbnail));
    return frames;
  } finally {
    player.release();
  }
}

function loadDuration(player: VideoPlayer): Promise<number> {
  if (player.status === 'readyToPlay') return Promise.resolve(player.duration);
  return new Promise((resolve, reject) => {
    const finish = (settle: () => void) => {
      clearTimeout(timer);
      subscription.remove();
      settle();
    };
    const timer = setTimeout(() => finish(() => reject(new Error('The video took too long to load'))), VIDEO_LOAD_TIMEOUT_MS);
    const subscription = player.addListener('statusChange', ({ status, error }) => {
      if (status === 'readyToPlay') finish(() => resolve(player.duration));
      if (status === 'error') finish(() => reject(new Error(error?.message ?? 'The video could not be read')));
    });
  });
}
