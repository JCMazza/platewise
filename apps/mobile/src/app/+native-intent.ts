/**
 * Every link from outside the app comes through here. What the app does itself does not.
 *
 * A link may say which screen to open and nothing else, so everything from the “?” on is dropped. The screens use that part among
 * themselves, for what only the app should ask for: the picker that opens by itself after a yes to AI, or the name a form starts
 * with. Dropping single names would not be enough, because the router takes a link apart more than once and would still find the
 * one that hides in `?x=1%26then%3Dimport`.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  const [address = path] = path.split('?');
  try {
    // Content shared from another app arrives as `platewise://expo-sharing`.
    return new URL(address, 'platewise://app').hostname === 'expo-sharing' ? '/handle-share' : address;
  } catch {
    return address;
  }
}
