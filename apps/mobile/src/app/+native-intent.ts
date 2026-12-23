/** Content shared from another app arrives as `platewise://expo-sharing`. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return new URL(path, 'platewise://app').hostname === 'expo-sharing' ? '/handle-share' : path;
  } catch {
    return path;
  }
}
