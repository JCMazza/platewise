import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useServices } from '@/services/app-services';
import type { CapturedMedia } from '@/services/media';

function toCapturedMedia({ uri, type, mimeType }: ImagePicker.ImagePickerAsset): CapturedMedia {
  if (type === 'video') return { kind: 'video', uri };
  // Phones save screenshots as PNG and camera pictures as JPEG or HEIC.
  return { kind: mimeType === 'image/png' ? 'screenshot' : 'photo', uri };
}

/** Uses the system picker, which needs no access to the rest of the library. */
export function useImportMedia() {
  const router = useRouter();
  const { draft } = useServices();
  return async (note?: string) => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'] });
    const asset = result.assets?.[0];
    if (!asset) return;
    void draft.getState().scan(toCapturedMedia(asset), note);
    router.dismissTo('/review');
  };
}

/** Android may close the app while the picker is open; the choice is then delivered on restart. */
export function useRecoverImport() {
  const router = useRouter();
  const { draft } = useServices();
  useEffect(() => {
    if (process.env.EXPO_OS !== 'android') return;
    void ImagePicker.getPendingResultAsync().then((result) => {
      const asset = result && 'assets' in result ? result.assets?.[0] : undefined;
      if (!asset) return;
      void draft.getState().scan(toCapturedMedia(asset));
      router.push('/review');
    });
  }, [draft, router]);
}
