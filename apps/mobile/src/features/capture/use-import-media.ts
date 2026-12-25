import * as ImagePicker from 'expo-image-picker';
import { useNavigation, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useServices } from '@/services/app-services';
import type { CapturedMedia } from '@/services/media';

function toCapturedMedia({ uri, type, mimeType }: ImagePicker.ImagePickerAsset): CapturedMedia {
  if (type === 'video') return { kind: 'video', uri };
  // Phones save screenshots as PNG and camera pictures as JPEG or HEIC.
  return { kind: mimeType === 'image/png' ? 'screenshot' : 'photo', uri };
}

/** Nobody closes a picker this soon after asking for it: it is still sliding in. */
const AT_ONCE_MS = 400;
/** How many pickers are open, or closed with the phone still at work on what was picked. */
let underWay = 0;

/**
 * Opens the system's picker. While the phone still copies a long video that somebody has given up on, Android takes the
 * picker for open: it answers the next call with “canceled” at once, and opens at the one after that.
 */
async function pickFromLibrary() {
  const open = () => ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'] });
  const mayBeRefused = underWay > 0;
  const askedAt = Date.now();
  underWay += 1;
  try {
    const result = await open();
    return result.canceled && mayBeRefused && Date.now() - askedAt < AT_ONCE_MS ? await open() : result;
  } finally {
    underWay -= 1;
  }
}

/**
 * Uses the system picker, which needs no access to the rest of the library. `isImporting` lasts from the start of the
 * picker until what was picked is open. That can take a while, with a long video or one that is not on the phone, and the
 * picker is gone by then. A note can still be typed meanwhile, so it is asked for at the end.
 */
export function useImportMedia() {
  const router = useRouter();
  const navigation = useNavigation();
  const { draft } = useServices();
  const [isImporting, setIsImporting] = useState(false);
  const importMedia = async (getNote?: () => string | undefined) => {
    setIsImporting(true);
    // Fails when the phone cannot hand over what was picked, for example a picture that is still in iCloud while there is no connection.
    const result = await pickFromLibrary().catch(() => undefined);
    const asset = result?.assets?.[0];
    // Whoever has gone on to another screen meanwhile has given it up, and must not be taken away from there.
    if ((result && !asset) || !navigation.isFocused()) {
      setIsImporting(false);
      return;
    }
    // The check screen says so when there is nothing to read. A dialog would come too early: an iPhone reports the failure
    // while its picker is still closing, drops whatever is presented meanwhile, and the app would wait behind it for good.
    const { scan, scanUnreadable } = draft.getState();
    void (asset ? scan(toCapturedMedia(asset), getNote?.()) : scanUnreadable());
    router.dismissTo('/review');
  };
  return { importMedia, isImporting };
}

/** Android may close the app while the picker is open; the choice is then delivered on restart. */
export function useRecoverImport() {
  const router = useRouter();
  const { draft } = useServices();
  useEffect(() => {
    if (process.env.EXPO_OS !== 'android') return;
    const open = (result: Awaited<ReturnType<typeof ImagePicker.getPendingResultAsync>>) => {
      const asset = result && 'assets' in result ? result.assets?.[0] : undefined;
      if (!asset) return;
      void draft.getState().scan(toCapturedMedia(asset));
      router.navigate('/review');
    };
    // One that cannot be read any more stays away without a word: whoever opens the app anew is not waiting for it.
    ImagePicker.getPendingResultAsync().then(open, () => undefined);
  }, [draft, router]);
}
